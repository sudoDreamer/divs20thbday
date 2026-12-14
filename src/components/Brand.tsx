import { Link } from 'react-router-dom';
import { useApp } from '../app/AppContext';
export default function Brand({ linked = true }: { linked?: boolean }) {
  const { site } = useApp();
  return linked ? (
    <Link to="/browse" className="wordmark" aria-label={`${site.wordmark} home`}>
      {site.wordmark}
    </Link>
  ) : (
    <span className="wordmark">{site.wordmark}</span>
  );
}
