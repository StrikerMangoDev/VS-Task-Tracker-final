import { prisma } from '@/lib/db/prisma';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { CheckCircle2, XCircle, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default async function VerificationQueuePage() {
  const pendingReports = await prisma.dailyReport.findMany({
    where: { status: 'SUBMITTED' },
    include: {
      user: true,
      department: true,
      entries: {
        include: { module: true }
      }
    },
    orderBy: { updatedAt: 'desc' }
  });

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E] flex items-center gap-2">
          <FileText className="h-6 w-6 text-brand-primary" /> Verification Queue
        </h2>
        <p className="text-[#737373] mt-1">Review and verify recently submitted departmental reports.</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {pendingReports.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {pendingReports.map((report) => (
              <div key={report.id} className="p-6 flex flex-col sm:flex-row gap-6 items-start sm:items-center justify-between hover:bg-gray-50/50 transition-colors">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="font-bold text-lg text-gray-900">{report.department?.name} Department</h3>
                    <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">
                      Needs Verification
                    </Badge>
                  </div>
                  <p className="text-sm text-gray-600 mb-1">
                    Submitted by: <span className="font-semibold">{report.user?.name}</span>
                  </p>
                  <p className="text-sm text-gray-500">
                    Report Date: {format(new Date(report.reportDate), 'MMMM d, yyyy')} • {report.entries.length} Module Entries
                  </p>
                </div>
                
                <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                  <Button variant="outline" className="w-full sm:w-auto border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700">
                    <XCircle className="h-4 w-4 mr-2" /> Request Correction
                  </Button>
                  <Button className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white">
                    <CheckCircle2 className="h-4 w-4 mr-2" /> Verify Report
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-16 text-center text-gray-400">
            <CheckCircle2 className="h-16 w-16 mx-auto mb-4 text-gray-200" />
            <h3 className="text-xl font-bold text-gray-600 mb-2">All Caught Up!</h3>
            <p>There are no submitted reports pending verification right now.</p>
          </div>
        )}
      </div>
    </div>
  );
}
