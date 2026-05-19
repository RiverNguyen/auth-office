import { Redirect, useLocalSearchParams } from 'expo-router';

type DetailParams = {
  id?: string | string[];
  documentId?: string | string[];
  from?: string | string[];
};

export default function DocumentDetailRoute() {
  const params = useLocalSearchParams<DetailParams>();
  const rawId = params.id ?? params.documentId;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const rawFrom = params.from;
  const from = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;

  if (!id) {
    return <Redirect href="/(drawer)/documents" />;
  }

  return (
    <Redirect
      href={{
        pathname: '/(drawer)/documents/[id]',
        params: from ? { id, from } : { id },
      }}
    />
  );
}

