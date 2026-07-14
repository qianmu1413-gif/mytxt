export type AccountClassificationGroup = {
  id: string;
  name: string;
  count: number;
  description?: string;
  alert?: boolean;
};

export type AccountClassificationMode = 'status' | 'registered' | 'custom';

export const normalizeAccountTags = (tags: any): string[] => {
  const source = Array.isArray(tags)
    ? tags
    : String(tags || '')
      .split(/[,，;；\n]+/);
  const seen = new Set<string>();
  const result: string[] = [];
  source.forEach((item) => {
    const tag = String(item || '').trim();
    if (!tag || seen.has(tag)) return;
    seen.add(tag);
    result.push(tag);
  });
  return result;
};

export const getAccountRegisteredAt = (account: any): string => (
  String(account?.registeredAt || account?.register_date || account?.created_at || account?.raw?.register_date || account?.raw?.created_at || '').trim()
);

const toTime = (value: string) => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
};

const formatDateKey = (value: string) => {
  const directDate = value.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (directDate) return directDate;
  const time = toTime(value);
  if (!time) return '';
  const date = new Date(time);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getRegistrationTimeGroupId = (account: any) => {
  const registeredAt = getAccountRegisteredAt(account);
  return formatDateKey(registeredAt) || 'unknown';
};

export const buildRegistrationTimeGroups = (accounts: any[]): AccountClassificationGroup[] => {
  const counts = new Map<string, number>();
  accounts.forEach((account) => {
    const id = getRegistrationTimeGroupId(account);
    counts.set(id, (counts.get(id) || 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([id, count]) => ({
      id,
      name: id === 'unknown' ? '未记录注册日期' : id,
      count,
      description: id === 'unknown' ? '缺少注册日期' : '按注册日期分组',
    }))
    .sort((left, right) => {
      if (left.id === 'unknown') return 1;
      if (right.id === 'unknown') return -1;
      return right.id.localeCompare(left.id);
    });
};

export const buildCustomTagGroups = (accounts: any[]): AccountClassificationGroup[] => {
  const counts = new Map<string, number>();
  accounts.forEach((account) => {
    normalizeAccountTags(account?.tags || account?.raw?.tags).forEach((tag) => {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    });
  });
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ id: tag, name: tag, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, 'zh-CN'));
};

export const accountMatchesRegistrationGroup = (account: any, groupId: string) => (
  groupId === 'all' || getRegistrationTimeGroupId(account) === groupId
);

export const accountMatchesCustomTagGroup = (account: any, tag: string) => (
  tag === 'all' || normalizeAccountTags(account?.tags || account?.raw?.tags).includes(tag)
);
