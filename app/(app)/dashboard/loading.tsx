import { Bone, SkeletonPage } from '@/components/Skeleton';

/** Start: header, CLOQI note, Tag|Woche, filter chips and the timeline – same shape as the real page. */
export default function Loading() {
  return (
    <SkeletonPage className="mx-auto max-w-5xl space-y-5">
      <header className="flex items-start gap-3">
        <div className="flex-1 space-y-2.5"><Bone className="h-3 w-44" /><Bone className="h-8 w-48" /></div>
        <Bone className="h-10 w-10 rounded-xl" />
        <Bone className="hidden h-10 w-32 rounded-xl lg:block" />
      </header>
      <div className="flex items-start gap-3 rounded-2xl border border-line bg-white p-3.5">
        <Bone className="h-9 w-9 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2"><Bone className="h-2.5 w-24" /><Bone className="h-3.5 w-4/5" /></div>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <Bone className="h-[46px] w-full rounded-2xl" />
          <div className="mt-3 flex gap-2">{['w-16', 'w-20', 'w-20', 'w-16', 'w-24'].map((w, i) => <Bone key={i} className={`h-8 ${w} shrink-0 rounded-full`} />)}</div>
          <Bone className="mx-auto mt-5 h-4 w-40" />
          <ul className="mt-4 space-y-2">
            {[0, 1, 2, 3, 4].map(i => (
              <li key={i} className="grid grid-cols-[40px_16px_minmax(0,1fr)] items-center">
                <Bone className="ml-auto mr-1.5 h-3 w-9" /><Bone className="mx-auto h-3 w-3 rounded-full" /><Bone className="h-[54px] rounded-2xl" />
              </li>
            ))}
          </ul>
        </div>
        <aside className="hidden space-y-3 xl:block">
          <Bone className="h-3 w-24" />
          {[0, 1, 2].map(i => <Bone key={i} className="h-[66px] rounded-2xl" />)}
          <Bone className="mt-2 h-[110px] rounded-2xl" />
        </aside>
      </div>
    </SkeletonPage>
  );
}
