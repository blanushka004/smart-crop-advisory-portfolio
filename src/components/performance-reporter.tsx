'use client';
import { useEffect } from 'react';

export function PerformanceReporter() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const report = () => {
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (!navigation) return;
      console.info(`[timing] page.dom-content-loaded ${Math.round(navigation.domContentLoadedEventEnd)}ms`);
      console.info(`[timing] page.load ${Math.round(navigation.loadEventEnd || performance.now())}ms`);
    };
    if (document.readyState === 'complete') report();
    else window.addEventListener('load', report, { once: true });
    return () => window.removeEventListener('load', report);
  }, []);
  return null;
}
