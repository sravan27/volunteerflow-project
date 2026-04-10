import { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import {
  PlanId,
  FeatureKey,
  AddOnId,
  PlanFeatures,
  hasFeature,
  getFeatureLimit,
  getUpgradePath,
  canPurchaseAddOn,
  FeatureValue,
} from '@/lib/pricing.config';

interface PlanContextValue {
  currentPlan: PlanId;
  /** True once the server-authoritative plan has been fetched. Gates should defer until ready. */
  planReady: boolean;
  activeAddOns: AddOnId[];
  addAddOn: (id: AddOnId) => void;
  removeAddOn: (id: AddOnId) => void;
  /** Returns true if the current plan includes the given feature.
   *  Uses server-fetched feature set once available; falls back to pricing.config until then. */
  can: (feature: FeatureKey) => boolean;
  limit: (feature: FeatureKey) => FeatureValue;
  upgradeRequired: (feature: FeatureKey) => PlanId | null;
  hasAddOn: (id: AddOnId) => boolean;
  canBuyAddOn: (id: AddOnId) => boolean;
  /** Internal — called only by PlanLoader. Not for use in components. */
  _loadFromServer: (plan: PlanId, features: Partial<PlanFeatures>) => void;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children, initialPlan = 'launch' }: { children: ReactNode; initialPlan?: PlanId }) {
  const [currentPlan, setCurrentPlan] = useState<PlanId>(initialPlan);
  const [planReady, setPlanReady] = useState(false);
  const [serverFeatures, setServerFeatures] = useState<Partial<PlanFeatures> | null>(null);
  const [activeAddOns, setActiveAddOns] = useState<AddOnId[]>([]);

  /** Resolve a feature: prefer server-fetched value, fall back to static pricing config. */
  const resolveFeature = (feature: FeatureKey): boolean => {
    if (serverFeatures && feature in serverFeatures) {
      const v = serverFeatures[feature as keyof PlanFeatures];
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return v > 0;
      if (v === 'unlimited') return true;
      return false;
    }
    return hasFeature(currentPlan, feature);
  };

  const can = (feature: FeatureKey): boolean => resolveFeature(feature);

  const limit = (feature: FeatureKey): FeatureValue => {
    if (serverFeatures && feature in serverFeatures) {
      return serverFeatures[feature as keyof PlanFeatures] as FeatureValue;
    }
    return getFeatureLimit(currentPlan, feature);
  };

  const upgradeRequired = (feature: FeatureKey): PlanId | null => {
    if (can(feature)) return null;
    return getUpgradePath(currentPlan, feature);
  };

  const hasAddOn = (id: AddOnId) => activeAddOns.includes(id);

  const addAddOn = (id: AddOnId) => {
    if (!activeAddOns.includes(id)) setActiveAddOns((p) => [...p, id]);
  };

  const removeAddOn = (id: AddOnId) => {
    setActiveAddOns((p) => p.filter((a) => a !== id));
  };

  const canBuyAddOn = (id: AddOnId) => canPurchaseAddOn(currentPlan, id);

  const _loadFromServer = useCallback((plan: PlanId, features: Partial<PlanFeatures>) => {
    const VALID: PlanId[] = ['launch', 'flow', 'impact'];
    setCurrentPlan(VALID.includes(plan) ? plan : 'launch');
    setServerFeatures(features);
    setPlanReady(true);
  }, []);

  return (
    <PlanContext.Provider
      value={{ currentPlan, planReady, activeAddOns, addAddOn, removeAddOn, can, limit, upgradeRequired, hasAddOn, canBuyAddOn, _loadFromServer }}
    >
      {children}
    </PlanContext.Provider>
  );
}

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('usePlan must be used inside <PlanProvider>');
  return ctx;
}
