import { isCustomProviderId } from 'model-bank/modelProvider';

import SurfaceSkeleton from '@/components/Skeleton/Surface';
import dynamic from '@/libs/next/dynamic';

const NewAPI = dynamic(() => import('./newapi'), {
  loading: () => <SurfaceSkeleton header={false} variant={'form'} />,
  ssr: false,
});
const SMAI = dynamic(() => import('./smai'), {
  loading: () => <SurfaceSkeleton header={false} variant={'form'} />,
  ssr: false,
});
const CustomProviderDetail = dynamic(() => import('./default/CustomProviderDetail'), {
  loading: () => <SurfaceSkeleton header={false} variant={'form'} />,
  ssr: false,
});
const ProviderGrid = dynamic(() => import('../(list)/ProviderGrid'), {
  loading: () => <SurfaceSkeleton header={false} variant={'grid'} />,
  ssr: false,
});
type ProviderDetailPageProps = {
  id?: string | null;
  onProviderSelect: (provider: string) => void;
};

const ProviderDetailPage = (props: ProviderDetailPageProps) => {
  const { id, onProviderSelect } = props;

  if (id === 'smai') return <SMAI />;
  if (id === 'newapi') return <NewAPI />;

  if (id && isCustomProviderId(id)) return <CustomProviderDetail id={id} key={id} />;

  return <ProviderGrid onProviderSelect={onProviderSelect} />;
};

export default ProviderDetailPage;
