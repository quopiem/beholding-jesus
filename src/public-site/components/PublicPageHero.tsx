import { ChevronRight } from 'lucide-react';

interface PublicPageHeroProps {
  badge: string;
  title: string;
  subtitle: string;
  onNavigateHome: () => void;
  scriptureText?: string;
  scriptureRef?: string;
}

export function PublicPageHero({badge,title,subtitle,onNavigateHome,scriptureText,scriptureRef}:PublicPageHeroProps) {
  return <section className="site-cover">
    <div className="site-wrap">
      <div className="site-crumb"><button onClick={onNavigateHome}>Home</button><ChevronRight size={15}/>{badge}</div>
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {scriptureText && <blockquote>“{scriptureText}” <cite>{scriptureRef}</cite></blockquote>}
    </div>
  </section>;
}
