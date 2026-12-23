import type { ReactNode } from 'react';

const icon = (children: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const HomeIcon = () => icon(<path d="M3.5 10 11 3.5 18.5 10v8.5h-5v-5h-5v5h-5z" />);
export const LessonsIcon = () => icon(<path d="M11 5.5C9 4 6 3.7 3 4v13c3-.3 6 0 8 1.500 2-1.500 5-1.800 8-1.500V4c-3-.3-6 0-8 1.500zm0 0v13" />);
export const DemoIcon = () => icon(<path d="M6 3v3m0 7v4M4 6h4v7H4zM16 5v3m0 7v4M14 8h4v7h-4z" />);
export const CalculatorIcon = () => icon(<path d="M5 3h12v16H5zM8 7h6M8 11h.01M11 11h.01M14 11h.01M8 15h.01M11 15h.01M14 15h.01" />);
