import { supabase } from './supabase-client';

export const categories = {
  recognition: 'Awards & Recognition',
  competition: 'Competition Milestones',
  leadership: 'Leadership & Impact',
} as const;
export type Category = keyof typeof categories;
export const positions = ['Standard', 'Primary', 'Secondary 1', 'Secondary 2'];

export type AchievementFields = {
  title: string;
  description: string;
  organization: string;
  date_label: string;
  categories: Category[];
  icon: string;
  certificate_file: string;
  external_url: string;
  featured_position: number | null;
  featured_label: string;
  sort_order: number;
  published: boolean;
};
export type Achievement = AchievementFields & { id: string; updated_at: string };

export function readAchievement(form: FormData): AchievementFields {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const selected = (Object.keys(categories) as Category[]).filter(key => form.getAll('categories').includes(key));
  const external = text('external_url');
  const icon = text('icon') || 'fa-award';
  const order = Number(text('sort_order'));
  if (!text('title') || !text('description') || !text('date_label')) {
    throw new Error('Enter a title, description and date label.');
  }
  if (!selected.length) throw new Error('Choose at least one section.');
  if (!Number.isInteger(order) || order < 0 || order > 2147483647) throw new Error('Use a non-negative whole number for the display order.');
  if (!/^fa-[a-z0-9-]+$/.test(icon)) throw new Error('Use a Font Awesome icon name such as fa-award.');
  if (external) {
    let url: URL;
    try { url = new URL(external); } catch { throw new Error('Enter a complete external URL.'); }
    if (!['http:', 'https:'].includes(url.protocol) || !/^https?:\/\/\S+$/i.test(external)) {
      throw new Error('Use an http or https link without spaces.');
    }
  }
  return {
    title: text('title'), description: text('description'), organization: text('organization'),
    date_label: text('date_label'), categories: selected, icon, external_url: external,
    certificate_file: String(form.get('certificate_file') ?? ''),
    featured_position: Number(text('featured_position')) || null, featured_label: text('featured_label'),
    sort_order: order, published: form.has('published'),
  };
}

export async function countAchievements() {
  const { count, error } = await supabase.from('achievements').select('id', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

export async function listAchievements(): Promise<Achievement[]> {
  const { data, error } = await supabase.from('achievements').select('*')
    .order('sort_order').order('created_at', { ascending: false });
  if (error) throw error;
  return data as Achievement[];
}

export async function saveAchievement(fields: AchievementFields, current: Achievement | null) {
  const table = supabase.from('achievements');
  const query = current
    ? table.update(fields).eq('id', current.id).eq('updated_at', current.updated_at)
    : table.insert(fields);
  const { data, error } = await query.select('id').maybeSingle();
  if (error?.code === '23505') throw new Error('That featured position is in use. Choose a free position or save as a draft.');
  if (error) throw new Error('Could not save the achievement. Check your connection and admin permissions.');
  if (!data) throw new Error('This entry changed or was removed. Reload before editing again.');
}

export async function deleteAchievement(item: Achievement) {
  const { data, error } = await supabase.from('achievements').delete()
    .eq('id', item.id).eq('updated_at', item.updated_at).select('id').maybeSingle();
  if (error || !data) throw new Error('Could not delete this entry. Reload to check its latest version and your access.');
}
