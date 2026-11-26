import { CardIcon } from "../../shared/ui/components/icon";
import { getPlatformSection, type PlatformView } from "./sections";

export function SectionLanding({
  view,
  onNavigate,
}: {
  view: PlatformView;
  onNavigate: (view: PlatformView) => void;
}) {
  const section = getPlatformSection(view);
  if (!section.placeholder) return null;

  return (
    <section className="section-landing panel" data-section={view}>
      <span className="section-icon"><CardIcon kind={section.icon} /></span>
      <span className="section-status">Coming next</span>
      <h2>{section.placeholder.title}</h2>
      <p>{section.placeholder.description}</p>
      <button className="button button-secondary" type="button" onClick={() => onNavigate("home")}>
        Back to home
      </button>
    </section>
  );
}
