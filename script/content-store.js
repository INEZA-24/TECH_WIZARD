(function () {
  const SUPABASE_URL = "https://znqjiafbqsrugzvjpsfy.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpucWppYWZicXNydWd6dmpwc2Z5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM2NzMxMTYsImV4cCI6MjA5OTI0OTExNn0.GHEFNhbrvE-IJpUW709irr36xdBHcCqCgNbU4PL0e3k";

  function validSlug(slug) {
    return typeof slug === "string" && /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/i.test(slug);
  }

  function webLink(value) {
    if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return "";
    try {
      const url = new URL(value);
      return url.username || url.password ? "" : url.href;
    } catch {
      return "";
    }
  }

  function publicStudy(project) {
    // Supabase embeds a one-to-one relationship as an object. Accept a singleton list too.
    const row = Array.isArray(project.study) ? project.study[0] : project.study;
    return project.published === true && row?.published === true ? row : null;
  }

  function normalizeProject(item) {
    const { study, ...project } = item;
    return {
      ...project,
      tags: Array.isArray(item.tags) ? item.tags.filter(tag => typeof tag === "string" && tag.trim()) : [],
      github: webLink(item.github).replace(/[.]git$/, ""),
      demo: webLink(item.demo),
      icon: item.icon || "fa-code",
      featured: item.featured === true,
      published: item.published !== false,
      sortOrder: item.sortOrder ?? item.sort_order ?? 0,
      detailsUrl: validSlug(item.slug) && publicStudy(item)
        ? "project.html?slug=" + encodeURIComponent(item.slug) : ""
    };
  }

  function isPdfCertificate(value){if(!value)return false;return String(value).split("?")[0].split("#")[0].toLowerCase().endsWith(".pdf")}
  function resolveCertificateAsset(value) {
    if (!value) return "";
    const upload = /^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9_-]{1,64}[.](pdf|webp)$/;
    if (upload.test(value)) {
      const endpoint = window.DOCUMENT_API_BASE_URL || "https://wizadmin.vercel.app/api/documents";
      return endpoint.replace(/\/$/, "") + "/" + value;
    }
    if (/^https?:\/\//i.test(value) || value.startsWith("/") || value.startsWith("images/") ||
        value.startsWith("portfolio-admin-starter/")) return value;
    const basePath = window.CERTIFICATE_ASSET_BASE_URL || "https://wizadmin.vercel.app/certificates";
    return basePath.replace(/\/$/, "") + "/" + encodeURIComponent(value.replace(/^certificates\//, ""));
  }
  function normalizeCertification(item){const certificateFile=item.certificateFile||item.certificate_file||item.image||"";const assetUrl=resolveCertificateAsset(certificateFile);const isPdf=isPdfCertificate(certificateFile||assetUrl);return{...item,issuedAt:item.issuedAt||item.issued_at||"",issuedAtLabel:item.issuedAtLabel||item.issued_at_label||"",skills:Array.isArray(item.skills)?item.skills:[],certificateFile,assetUrl,isPdf,fileType:isPdf?"pdf":"image",image:isPdf?"":assetUrl,icon:item.icon||"fa-certificate",published:item.published!==false,sortOrder:item.sortOrder??item.sort_order??0}}
  async function fetchSupabaseTable(table, query = "select=*&published=eq.true&order=sort_order.asc,created_at.desc") {
    const endpoint = SUPABASE_URL + "/rest/v1/" + table + "?" + query;
    const response = await fetch(endpoint, {
      method: "GET",
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY },
      cache: "no-store"
    });
    if (!response.ok) {
      const error = new Error("Supabase request failed for " + table + ": " + response.status);
      if (response.status === 404) error.code = (await response.json()).code;
      throw error;
    }
    return response.json();
  }
  async function fetchJson(path){const response=await fetch(path,{cache:"no-store"});if(!response.ok)throw new Error("Failed to load "+path);return response.json()}
  async function loadProjects() {
    try {
      // Left embed keeps the original card when its case study is absent or private.
      const rows = await fetchSupabaseTable("projects",
        "select=*,study:project_case_studies(published)&published=eq.true" +
        "&study.published=eq.true&order=sort_order.asc,created_at.desc");
      return rows.filter(row => row.published === true).map(normalizeProject);
    } catch (error) {
      console.warn("Unable to load case study links.", error);
    }
    // Preserve the original list if the relationship is temporarily unavailable.
    let rows;
    try {
      rows = await fetchSupabaseTable("projects");
    } catch (error) {
      console.warn("Supabase projects unavailable. Using local JSON fallback.", error);
      rows = (await fetchJson("data/projects.json")).projects || [];
    }
    return rows.filter(row => row.published !== false)
      .map(row => normalizeProject({ ...row, study: null }));
  }

  async function loadCaseStudy(slug) {
    if (!validSlug(slug)) return null;
    const rows = await fetchSupabaseTable("projects",
      "select=*,study:project_case_studies!inner(*)&published=eq.true" +
      "&study.published=eq.true&slug=eq." + encodeURIComponent(slug) + "&limit=1");
    const project = rows[0];
    if (!project || project.slug !== slug) return null;
    const study = publicStudy(project);
    if (!study || study.project_id !== project.id) return null;
    return { ...normalizeProject(project), study };
  }

  async function loadCertifications(){try{return(await fetchSupabaseTable("certifications")).map(normalizeCertification)}catch(error){console.warn("Supabase certifications unavailable. Using local JSON fallback.",error);const data=await fetchJson("data/certifications.json");return(data.certifications||[]).filter(item=>item.published!==false).map(normalizeCertification)}}
  async function loadAchievements() {
    let rows;
    try {
      rows = await fetchSupabaseTable("achievements");
    } catch (error) {
      // Preview before migration only. Never restore hidden entries after an empty result.
      if (error.code !== "PGRST205") throw error;
      rows = await fetchJson("data/achievements.json");
    }
    return rows.filter(item => item.published === true);
  }
  window.PortfolioContentStore={loadProjects,loadCaseStudy,loadCertifications,loadAchievements,resolveCertificateAsset,isPdfCertificate};
})();
