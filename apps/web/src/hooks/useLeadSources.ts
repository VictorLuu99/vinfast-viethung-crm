import { useQuery } from '@tanstack/react-query';

const SEED_SOURCES = [
  { id: 'fb_ads', name: 'FB Ads' },
  { id: 'comment_fb', name: 'Comment FB' },
  { id: 'inbox_fb', name: 'Inbox FB' },
  { id: 'zalo', name: 'Zalo OA' },
  { id: 'call_in', name: 'Gọi đến' },
  { id: 'website', name: 'Website' },
  { id: 'referral', name: 'Giới thiệu' },
  { id: 'tiktok', name: 'TikTok' },
  { id: 'event', name: 'Sự kiện' },
  { id: 'old_customer', name: 'Khách cũ' },
  { id: 'carry_over', name: 'Chuyển tháng' },
];

export function useLeadSources() {
  return useQuery({
    queryKey: ['lead-sources'],
    queryFn: async () => SEED_SOURCES,
    staleTime: Infinity,
  });
}
