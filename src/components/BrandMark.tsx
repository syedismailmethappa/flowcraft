export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fcBrandGrad" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="60%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="24" height="24" rx="6" fill="url(#fcBrandGrad)" fillOpacity="0.14" stroke="url(#fcBrandGrad)" strokeWidth="1.5" />
      <circle cx="9" cy="9" r="2.3" fill="#8B5CF6" />
      <circle cx="19" cy="14" r="2.3" fill="#3B82F6" />
      <circle cx="9" cy="19" r="2.3" fill="#22D3EE" />
      <path d="M11.3 9H13.6C15.1 9 15.8 14 16.7 14M11.3 19H13.6C15.1 19 15.8 14 16.7 14" stroke="url(#fcBrandGrad)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
