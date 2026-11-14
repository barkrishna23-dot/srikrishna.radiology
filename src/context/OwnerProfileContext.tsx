import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { siteConfig } from '../data/content';
import { PublicOwnerInfo } from '../types';
import { getPublicOwnerInfo } from '../lib/supabase';

interface OwnerProfileContextType {
  ownerInfo: PublicOwnerInfo;
  refreshOwnerInfo: () => Promise<void>;
  setLocalOwnerInfo: (patch: Partial<PublicOwnerInfo>) => void;
}

export const SECTION_VISIBILITY_KEY = 'sk_section_visibility';

function readStoredVisibility(): { show_creative: boolean; show_portfolio: boolean } {
  try {
    const raw = localStorage.getItem(SECTION_VISIBILITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        show_creative?: boolean;
        show_portfolio?: boolean;
      };
      return {
        show_creative: Boolean(parsed.show_creative),
        show_portfolio: Boolean(parsed.show_portfolio),
      };
    }
  } catch {
    // ignore
  }
  return { show_creative: false, show_portfolio: false };
}

function writeStoredVisibility(showCreative: boolean, showPortfolio: boolean) {
  try {
    localStorage.setItem(
      SECTION_VISIBILITY_KEY,
      JSON.stringify({ show_creative: showCreative, show_portfolio: showPortfolio })
    );
  } catch {
    // ignore
  }
}

const initialVis = readStoredVisibility();

const defaultOwnerInfo: PublicOwnerInfo = {
  name: siteConfig.ownerName,
  phone: siteConfig.phoneDisplay,
  email: siteConfig.email,
  portrait_url: null,
  show_creative: initialVis.show_creative,
  show_portfolio: initialVis.show_portfolio,
};

const OwnerProfileContext = createContext<OwnerProfileContextType>({
  ownerInfo: defaultOwnerInfo,
  refreshOwnerInfo: async () => {},
  setLocalOwnerInfo: () => {},
});

export const OwnerProfileProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [ownerInfo, setOwnerInfo] = useState<PublicOwnerInfo>(defaultOwnerInfo);

  const refreshOwnerInfo = useCallback(async () => {
    const remote = await getPublicOwnerInfo();
    if (remote) {
      setOwnerInfo((prev) => {
        const nextCreative = remote.hasVisibilityFields
          ? remote.show_creative
          : prev.show_creative;
        const nextPortfolio = remote.hasVisibilityFields
          ? remote.show_portfolio
          : prev.show_portfolio;

        if (remote.hasVisibilityFields) {
          writeStoredVisibility(nextCreative, nextPortfolio);
        }

        return {
          name: remote.name || siteConfig.ownerName,
          phone: remote.phone || siteConfig.phoneDisplay,
          email: remote.email || siteConfig.email,
          portrait_url: remote.portrait_url || null,
          show_creative: nextCreative,
          show_portfolio: nextPortfolio,
        };
      });
      if (remote.portrait_url) {
        try {
          localStorage.setItem('srikrishna_portrait_photo', remote.portrait_url);
        } catch {
          // ignore
        }
      }
    }
  }, []);

  useEffect(() => {
    refreshOwnerInfo();
  }, [refreshOwnerInfo]);

  const setLocalOwnerInfo = (patch: Partial<PublicOwnerInfo>) => {
    setOwnerInfo((prev) => {
      const next = { ...prev, ...patch };
      if (
        typeof patch.show_creative === 'boolean' ||
        typeof patch.show_portfolio === 'boolean'
      ) {
        writeStoredVisibility(next.show_creative, next.show_portfolio);
      }
      return next;
    });
  };

  return (
    <OwnerProfileContext.Provider
      value={{ ownerInfo, refreshOwnerInfo, setLocalOwnerInfo }}
    >
      {children}
    </OwnerProfileContext.Provider>
  );
};

export const useOwnerProfile = () => useContext(OwnerProfileContext);
