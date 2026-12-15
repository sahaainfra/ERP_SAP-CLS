import { QueryError, Skeleton } from '../../../platform/feedback/states.jsx';
import { useT } from '../../../platform/i18n/index.js';

export default function QueryState({ query, what, permission }) {
  const t = useT('iam');
  if (query.isPending) return <Skeleton label={t('query.loading', { what })} />;
  if (!query.isError) return null;
  return <QueryError error={query.error} what={what} permission={permission} onRetry={() => query.refetch()} />;
}
