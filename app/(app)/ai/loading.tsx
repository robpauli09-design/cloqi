import { Bone, SkeletonPage } from '@/components/Skeleton';

/** Empty chat: mascot, greeting, input and suggestion chips as one centred group – exactly like the real page. */
export default function Loading() {
  return (
    <SkeletonPage className="mx-auto -mb-32 flex min-h-[calc(100dvh-1.25rem)] max-w-3xl flex-col pb-24 lg:-mb-10 lg:min-h-[calc(100dvh-2rem)] lg:pb-0">
      <div className="hidden gap-3 lg:fixed lg:right-7 lg:top-6 lg:flex"><Bone className="h-6 w-6 rounded-full" /><Bone className="h-6 w-6 rounded-full" /></div>
      <div className="mt-auto flex flex-col items-center gap-3 pt-6">
        <Bone className="h-14 w-14 rounded-full" />
        <Bone className="mt-2 h-6 w-60" />
        <Bone className="h-3.5 w-72 max-w-full" />
      </div>
      <Bone className="mx-auto mt-6 h-[58px] w-full max-w-2xl rounded-3xl" />
      <div className="mx-auto mb-auto mt-5 flex w-full max-w-2xl flex-wrap justify-center gap-2 pb-6">
        {['w-36', 'w-44', 'w-40'].map((w, i) => <Bone key={i} className={`h-9 ${w} rounded-full`} />)}
      </div>
    </SkeletonPage>
  );
}
