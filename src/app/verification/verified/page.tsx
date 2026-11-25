import { prisma } from '@/lib/db/prisma';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { History, Search } from 'lucide-react';

export default async function VerifiedReportsPage() {
  const verifiedReports = await prisma.dailyReport.findMany({
    where: { status: 'VERIFIED' },
    include: {
      user: true,
      department: true,
      entries: true
    },
    orderBy: { updatedAt: 'desc' },
    take: 50 // Limit to recent 50 for performance
  });

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E] flex items-center gap-2">
          <History className="h-6 w-6 text-brand-primary" /> Verified Reports History
        </h2>
        <p className="text-[#737373] mt-1">Browse the history of all successfully verified departmental reports.</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {verifiedReports.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {verifiedReports.map((report) => (
              <div key={report.id} className="p-6 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between hover:bg-gray-50/50 transition-colors">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <h3 className="font-bold text-lg text-gray-900">{report.department?.name}</h3>
                    <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
                      Verified
                    </Badge>
                  </div>
                  <p className="text-sm text-gray-600 mb-1">
                    Manager: <span className="font-semibold">{report.user?.name}</span>
                  </p>
                  <p className="text-sm text-gray-500">
                    Report Date: {format(new Date(report.reportDate), 'MMMM d, yyyy')}
                  </p>
                </div>
                
                <div className="text-right flex flex-col items-end gap-1">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Verified On</span>
                  <span className="text-sm font-medium text-gray-700">
                    {format(new Date(report.updatedAt), 'MMM d, yyyy h:mm a')}
                  </span>
                  <div className="mt-2 text-xs text-brand-primary font-semibold bg-brand-primary/10 px-2.5 py-1 rounded-md">
                    {report.entries.length} Module Entries
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-16 text-center text-gray-400">
            <Search className="h-16 w-16 mx-auto mb-4 text-gray-200" />
            <h3 className="text-xl font-bold text-gray-600 mb-2">No Verified Reports</h3>
            <p>You have not verified any reports yet.</p>
          </div>
        )}
      </div>
    </div>
  );
}
