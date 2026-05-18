import { Redirect, useLocalSearchParams } from 'expo-router';

type DetailParams = {
  id?: string | string[];
  documentId?: string | string[];
};

export default function DocumentDetailRoute() {
  const params = useLocalSearchParams<DetailParams>();
  const rawId = params.id ?? params.documentId;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;

  if (!id) {
    return <Redirect href="/(drawer)/documents" />;
  }

  return (
    <Redirect
      href={{
        pathname: '/(drawer)/documents/[id]',
        params: { id },
      }}
    />
  );
}

