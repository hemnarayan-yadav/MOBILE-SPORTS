import { useInfiniteQuery } from '@tanstack/react-query';

// An infinite list over the API's paged lists (`{ items, pagination }`): the
// phone's counterpart of the web's numbered pagination. `fetchPage({ page })`
// asks for one page; the next page exists while `page < totalPages`. A list
// that names its rows otherwise (a leaderboard's `entries`) says so in `itemsOf`.
const pageItems = (page) => page.items;

export function usePagedQuery({ queryKey, fetchPage, itemsOf = pageItems, ...options }) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage({ page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last?.pagination && last.pagination.page < last.pagination.totalPages
        ? last.pagination.page + 1
        : undefined,
    ...options,
  });
  const items = query.data?.pages.flatMap(itemsOf) ?? [];
  // How many there are in all; not known until the first page is in.
  const total = query.data?.pages[0]?.pagination?.total;
  return { ...query, items, total };
}
