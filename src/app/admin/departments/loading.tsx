export default function AdminDepartmentsLoading() {
  return (
    <div className="space-y-6 max-w-[1700px] mx-auto pb-12 animate-pulse">
      <div className="flex flex-col xl:flex-row gap-6 mt-4">
        {/* Teams Sidebar Skeleton */}
        <div className="w-full xl:w-56 shrink-0 flex flex-col gap-2.5">
          <div className="h-6 w-24 bg-gray-200/60 rounded mb-2"></div>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-11 w-full bg-white/40 rounded-2xl border border-white/40"></div>
          ))}
        </div>

        {/* Main Content Area Skeleton */}
        <div className="w-full xl:flex-1 min-w-0 space-y-6">
          <div className="h-16 rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 flex items-center justify-between px-6">
            <div className="h-6 w-48 bg-gray-200/60 rounded"></div>
            <div className="flex gap-2">
              <div className="h-9 w-24 bg-gray-200/60 rounded-lg"></div>
              <div className="h-9 w-32 bg-gray-200/60 rounded-lg"></div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 p-5">
                <div className="h-4 w-20 bg-gray-200/60 rounded mb-2"></div>
                <div className="h-8 w-12 bg-gray-300/60 rounded"></div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 p-6 min-h-[350px]">
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 w-full bg-gray-200/30 rounded-xl"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
