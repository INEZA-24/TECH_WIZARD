(function () {
  const SUPABASE_URL = "https://znqjiafbqsrugzvjpsfy.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpucWppYWZicXNydWd6dmpwc2Z5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM2NzMxMTYsImV4cCI6MjA5OTI0OTExNn0.GHEFNhbrvE-IJpUW709irr36xdBHcCqCgNbU4PL0e3k";

  function normalizeProject(item){return{...item,tags:Array.isArray(item.tags)?item.tags:[],github:item.github||"",demo:item.demo||"",icon:item.icon||"fa-code",featured:item.featured===true,published:item.published!==false,sortOrder:item.sortOrder??item.sort_order??0}}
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
  async function fetchSupabaseTable(table) {
    const endpoint = SUPABASE_URL + "/rest/v1/" + table + "?select=*&published=eq.true&order=sort_order.asc,created_at.desc";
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
  async function loadProjects(){try{return(await fetchSupabaseTable("projects")).map(normalizeProject)}catch(error){console.warn("Supabase projects unavailable. Using local JSON fallback.",error);const data=await fetchJson("data/projects.json");return(data.projects||[]).filter(item=>item.published!==false).map(normalizeProject)}}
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
  window.PortfolioContentStore={loadProjects,loadCertifications,loadAchievements,resolveCertificateAsset,isPdfCertificate};
})();
