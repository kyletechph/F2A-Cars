import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface Business {
  businessName: string;
  supportEmail: string;
  supportPhone: string;
  address: string;
  directions: string;
  hours: string;
  facebookUrl: string;
  messengerUrl: string;
}

/** Used until the API answers, so buttons and the footer never render empty. Matches the server defaults. */
const FALLBACK: Business = {
  businessName: 'F2A Quality Cars',
  supportEmail: 'franz_aldover2005@yahoo.com',
  supportPhone: '0927 775 5709',
  address: 'Timog Avenue, Quezon City, Metro Manila',
  directions: 'From EDSA, take the Quezon Avenue exit, then turn right onto Timog Avenue. Free customer parking.',
  hours: 'Open 24/7',
  facebookUrl: 'https://www.facebook.com/F2Acars',
  messengerUrl: 'https://m.me/F2Acars',
};

/** The dealer's public details, editable by an administrator in Settings. */
export function useBusiness(): Business {
  const q = useQuery({ queryKey: ['settings-public'], queryFn: () => api.get<Business>('/settings/public'), staleTime: 10 * 60_000 });
  return { ...FALLBACK, ...q.data };
}

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const mapEmbedUrl = (address: string) => `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`;
export const mapLinkUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
