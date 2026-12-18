import type { PublicPageId } from './types';

export const pages: Record<PublicPageId, string> = {
  home: 'Home', sermons:'Sermons', about: 'Our church', 'vision-mission': 'Vision & mission', beliefs: 'What we believe',
  ministries: 'Our ministries', 'life-groups': 'Life groups', prayer: 'Prayer',
  events: 'Events', 'first-time': 'Plan your visit', contact: 'Contact & directions'
};

export function publicPage(): PublicPageId | undefined {
  const key = location.hash.slice(2);
  return location.hash.startsWith('#/') && Object.hasOwn(pages, key) ? key as PublicPageId : undefined;
}

export function pageLink(page: PublicPageId) {
  return '#/' + page;
}
