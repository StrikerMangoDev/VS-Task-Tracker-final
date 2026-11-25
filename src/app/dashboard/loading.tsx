export default function DashboardLoading() {
  return (
    <div className="space-y-6 max-w-[1700px] mx-auto pb-12 animate-pulse">
      <div className="h-16 rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 flex items-center justify-between px-6">
        <div className="h-6 w-56 bg-gray-200/60 rounded-lg"></div>
        <div className="h-9 w-36 bg-gray-200/60 rounded-lg"></div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 p-6 flex justify-between items-center">
            <div className="space-y-2">
              <div className="h-4 w-20 bg-gray-200/60 rounded"></div>
              <div className="h-8 w-14 bg-gray-300/60 rounded"></div>
            </div>
            <div className="h-12 w-12 rounded-full bg-gray-200/60"></div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white/40 backdrop-blur-md border border-white/40 p-6 min-h-[450px]">
        <div className="h-10 w-full bg-gray-200/50 rounded-xl mb-4"></div>
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-14 w-full bg-gray-200/40 rounded-xl"></div>
          ))}
        </div>
      </div>
    </div>
  );
}
