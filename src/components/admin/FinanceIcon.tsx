export function FinanceIcon({name,className=""}:{name:string;className?:string}) {
  const paths:Record<string,React.ReactNode>={
    wallet:<><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M4 5V3h13v2m0 7h4m-5 3h.01"/></>,
    lock:<><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 3v4"/></>,
    inbox:<><path d="m5 4-3 11v5h20v-5L19 4Z"/><path d="M2 14h6l1 3h6l1-3h6"/></>,
    home:<><path d="m3 10 9-7 9 7"/><path d="M5 9v11h5v-6h4v6h5V9"/></>,
    games:<><path d="M7 7h10c3 0 4 4 4 8s-2 5-5 1H8c-3 4-5 3-5-1s1-8 4-8Z"/><path d="M7 10v5m-2-2h4m6-1h.01m3 2h.01"/></>,
    agreements:<><path d="M6 3h9l3 3v15H6Z"/><path d="M9 10h6m-6 4h6m-6 3h4"/></>,
    payments:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/></>,
    funding:<><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 4 16 4 16 0V5M4 11v6c0 4 16 4 16 0v-6"/></>,
    reports:<path d="M5 20v-7m7 7V8m7 12V3"/>,
    settings:<><path d="m9 3-1 3-3 1-2 4 2 2-1 3 4 3 3-1 3 1 4-3-1-3 2-2-2-4-3-1-1-3Z"/><circle cx="11" cy="11" r="3"/></>,
    more:<><circle cx="4" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="20" cy="12" r="1"/></>,
    plus:<path d="M12 3v18M3 12h18"/>,
    chevron:<path d="m9 5 7 7-7 7"/>,
    alert:<><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/></>,
    chart:<><path d="M12 3v9h9A9 9 0 0 0 12 3Z"/><path d="M8 4a9 9 0 1 0 12 12H8Z"/></>,
    edit:<><path d="m4 16 12-12 4 4L8 20H4Z"/><path d="m13 7 4 4"/></>,
    arrow:<path d="M4 12h16m-6-6 6 6-6 6"/>,
    menu:<path d="M4 6h16M4 12h16M4 18h16"/>,
    close:<path d="m5 5 14 14M5 19 19 5"/>,
    pause:<><path d="M8 5v14M16 5v14"/></>,
    play:<path d="m8 4 12 8-12 8Z"/>,
  };
  return <svg className={className} width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]??paths.agreements}</svg>;
}
