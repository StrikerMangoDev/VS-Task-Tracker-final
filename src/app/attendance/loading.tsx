export default function AttendanceLoading() {
  return (
    <div className="space-y-6 max-w-[1700px] mx-auto pb-12 animate-pulse">
      {/* Top Header Skeleton */}
      <div className="h-16 rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 flex items-center justify-between px-6">
        <div className="h-6 w-48 bg-gray-200/60 rounded-lg"></div>
        <div className="flex gap-3">
          <div className="h-9 w-32 bg-gray-200/60 rounded-lg"></div>
          <div className="h-9 w-28 bg-gray-200/60 rounded-lg"></div>
        </div>
      </div>

      {/* Stats Cards Skeleton */}
      <div className="grid gap-4 md:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 p-6 flex justify-between items-center">
            <div className="space-y-2">
              <div className="h-4 w-20 bg-gray-200/60 rounded"></div>
              <div className="h-8 w-12 bg-gray-300/60 rounded"></div>
            </div>
            <div className="h-12 w-12 rounded-full bg-gray-200/60"></div>
          </div>
        ))}
      </div>

      {/* Main Content Area Skeleton */}
      <div className="rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 p-6 min-h-[400px] flex flex-col gap-4">
        <div className="h-10 w-full bg-gray-200/50 rounded-xl"></div>
        <div className="space-y-3 pt-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-12 w-full bg-gray-200/40 rounded-xl"></div>
          ))}
        </div>
      </div>
    </div>
  );
}
