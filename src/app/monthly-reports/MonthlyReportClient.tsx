'use client';

import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { 
  Calendar, FileText, CheckCircle2, AlertCircle, Target, TrendingUp, Download, Printer,
  ArrowUpCircle, AlertTriangle, BarChart3, Star, MoreHorizontal, User as UserIcon
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ComposedChart, Line } from 'recharts';

export default function MonthlyReportClient({ departmentName }: any) {
  
  // Dummy data for charts
  const trendData = [
    { name: '1 Oct', Target: 30, Achieved: 26 },
    { name: '5 Oct', Target: 35, Achieved: 31 },
    { name: '10 Oct', Target: 29, Achieved: 28 },
    { name: '15 Oct', Target: 36, Achieved: 42 },
    { name: '20 Oct', Target: 36, Achieved: 38 },
    { name: '25 Oct', Target: 39, Achieved: 48 },
    { name: '31 Oct', Target: 49, Achieved: 39 },
  ];

  const moduleData = [
    { name: 'Ad Creative', Target: 55, Achieved: 47, Achievement: 90 },
    { name: 'Social Channels', Target: 60, Achieved: 50, Achievement: 95 },
    { name: 'Brand', Target: 34, Achieved: 25, Achievement: 85 },
    { name: 'Podcast', Target: 35, Achieved: 26, Achievement: 80 },
  ];

  const tableData = [
    { id: 1, module: 'Ad Creative', reports: 8, verified: 7, pending: 1, correction: 0, target: 80, achieved: 76, pct: 95, status: 'On Track' },
    { id: 2, module: 'Social Channels', reports: 8, verified: 7, pending: 1, correction: 0, target: 100, achieved: 82, pct: 82, status: 'Needs Attention' },
    { id: 3, module: 'Brand', reports: 6, verified: 5, pending: 1, correction: 0, target: 50, achieved: 44, pct: 88, status: 'On Track' },
    { id: 4, module: 'Podcast', reports: 6, verified: 5, pending: 0, correction: 1, target: 50, achieved: 44, pct: 88, status: 'On Track' },
  ];

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12">
      {/* Header */}
      <div className="flex justify-between items-start">
        <div>
          <div className="flex items-center text-sm text-[#737373] mb-2">
            <span className="text-[#D4AF37] font-medium">Home</span>
            <span className="mx-2">&gt;</span>
            <span className="text-[#D4AF37] font-medium">Monthly Reports</span>
            <span className="mx-2">&gt;</span>
            <span>{departmentName}</span>
          </div>
          <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E]">Monthly Report - {departmentName}</h2>
          <p className="text-[#737373]">View detailed monthly performance report for your {departmentName} team.</p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" className="h-9 font-normal text-muted-foreground bg-white">
            <Calendar className="mr-2 h-4 w-4" />
            October 2026
          </Button>
          <Button variant="outline" className="h-9 font-medium text-gray-700 bg-white">
            <Download className="mr-2 h-4 w-4" /> Export Excel
          </Button>
          <Button className="h-9 bg-brand-primary hover:bg-brand-hover text-white">
            <Printer className="mr-2 h-4 w-4" /> Generate PDF
          </Button>
        </div>
      </div>

      {/* KPIs Row */}
      <div className="grid gap-4 md:grid-cols-6">
        <KpiCard title="Total Reports" value="28" icon={<FileText className="h-5 w-5 text-amber-500" />} trend={{ value: 12, isPositive: true }} subtitle="vs September (25)" className="col-span-1 border-b-4 border-b-amber-500" />
        <KpiCard title="Total Target" value="280" icon={<Target className="h-5 w-5 text-red-500" />} subtitle="This Month" className="col-span-1 border-b-4 border-b-red-500" />
        <KpiCard title="Total Achieved" value="246" icon={<TrendingUp className="h-5 w-5 text-green-500" />} trend={{ value: 87.9, isPositive: true }} className="col-span-1 border-b-4 border-b-green-500" />
        <KpiCard title="Verified Reports" value="24" icon={<CheckCircle2 className="h-5 w-5 text-green-500" />} trend={{ value: 85.7, isPositive: true }} className="col-span-1 border-b-4 border-b-green-500" />
        <KpiCard title="Pending Verification" value="3" icon={<AlertCircle className="h-5 w-5 text-amber-500" />} trend={{ value: 10.7, isPositive: true }} className="col-span-1 border-b-4 border-b-amber-500" />
        <KpiCard title="Correction Required" value="1" icon={<AlertTriangle className="h-5 w-5 text-red-500" />} trend={{ value: 3.6, isPositive: false }} className="col-span-1 border-b-4 border-b-red-500" />
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Left Column (8/12) */}
        <div className="col-span-12 lg:col-span-8 space-y-6">
          
          <div className="grid grid-cols-2 gap-6">
            {/* Trend Chart */}
            <Card className="border-0 shadow-sm rounded-xl">
              <div className="flex justify-between items-center p-4 border-b">
                <h3 className="text-sm font-bold text-[#2A2B2E]">Monthly Performance Trend</h3>
              </div>
              <CardContent className="pt-4 h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                    <YAxis fontSize={10} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{fill: 'transparent'}} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                    <Bar dataKey="Target" fill="#A47148" radius={[2, 2, 0, 0]} maxBarSize={20} />
                    <Bar dataKey="Achieved" fill="#1F2937" radius={[2, 2, 0, 0]} maxBarSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Module Chart */}
            <Card className="border-0 shadow-sm rounded-xl">
              <div className="flex justify-between items-center p-4 border-b">
                <h3 className="text-sm font-bold text-[#2A2B2E]">Module-wise Performance</h3>
              </div>
              <CardContent className="pt-4 h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={moduleData} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="left" fontSize={10} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="right" orientation="right" fontSize={10} axisLine={false} tickLine={false} tickFormatter={(val) => `${val}%`} />
                    <Tooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                    <Bar yAxisId="left" dataKey="Target" fill="#A47148" radius={[2, 2, 0, 0]} maxBarSize={20} />
                    <Bar yAxisId="left" dataKey="Achieved" fill="#1F2937" radius={[2, 2, 0, 0]} maxBarSize={20} />
                    <Line yAxisId="right" type="monotone" dataKey="Achievement" stroke="#10b981" strokeWidth={2} dot={{ r: 4 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Table */}
          <Card className="border-0 shadow-sm rounded-xl">
            <div className="flex border-b bg-gray-50/50 rounded-t-xl px-2">
              <button className="px-4 py-3 text-sm font-medium border-b-2 border-brand-primary text-brand-primary bg-white">Module-wise Report</button>
              <button className="px-4 py-3 text-sm font-medium border-b-2 border-transparent text-gray-500 hover:text-gray-700">Daily Breakdown</button>
              <button className="px-4 py-3 text-sm font-medium border-b-2 border-transparent text-gray-500 hover:text-gray-700">Team Member Performance</button>
              <button className="px-4 py-3 text-sm font-medium border-b-2 border-transparent text-gray-500 hover:text-gray-700">Status-wise Reports</button>
            </div>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead className="bg-white border-b">
                  <tr className="text-left text-gray-500 font-medium text-xs">
                    <th className="p-3 pl-4">#</th>
                    <th className="p-3">Module</th>
                    <th className="p-3 text-center">Total Reports</th>
                    <th className="p-3 text-center">Verified</th>
                    <th className="p-3 text-center">Pending</th>
                    <th className="p-3 text-center">Correction</th>
                    <th className="p-3 text-center">Target</th>
                    <th className="p-3 text-center">Achieved</th>
                    <th className="p-3">Achievement</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tableData.map((row) => (
                    <tr key={row.id} className="border-b last:border-0 hover:bg-gray-50/50">
                      <td className="p-3 pl-4 text-gray-500">{row.id}</td>
                      <td className="p-3 font-medium text-gray-800">{row.module}</td>
                      <td className="p-3 text-center text-gray-600">{row.reports}</td>
                      <td className="p-3 text-center text-gray-600">{row.verified}</td>
                      <td className="p-3 text-center text-gray-600">{row.pending}</td>
                      <td className="p-3 text-center text-gray-600">{row.correction}</td>
                      <td className="p-3 text-center text-gray-600">{row.target}</td>
                      <td className="p-3 text-center font-bold text-gray-800">{row.achieved}</td>
                      <td className="p-3">
                        <div className={`text-xs font-bold mb-1 ${row.pct >= 90 ? 'text-green-600' : 'text-amber-600'}`}>{row.pct}%</div>
                        <div className="h-1.5 w-16 bg-gray-100 rounded-full overflow-hidden">
                          <div className={`h-full ${row.pct >= 90 ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${row.pct}%` }}></div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-1 rounded text-xs font-medium ${row.status === 'On Track' ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-600'}`}>
                          {row.status}
                        </span>
                      </td>
                      <td className="p-3 text-gray-400">
                        <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-4 w-4" /></Button>
                      </td>
                    </tr>
                  ))}
                  {/* Total Row */}
                  <tr className="bg-gray-50/50 font-bold border-t-2">
                    <td className="p-3 pl-4"></td>
                    <td className="p-3 text-gray-800">Total</td>
                    <td className="p-3 text-center">28</td>
                    <td className="p-3 text-center">24</td>
                    <td className="p-3 text-center">3</td>
                    <td className="p-3 text-center">1</td>
                    <td className="p-3 text-center">280</td>
                    <td className="p-3 text-center text-black">246</td>
                    <td className="p-3">
                      <div className="text-xs text-green-600 mb-1">87.9%</div>
                      <div className="h-1.5 w-16 bg-gray-200 rounded-full overflow-hidden">
                        <div className="h-full bg-green-500" style={{ width: '87.9%' }}></div>
                      </div>
                    </td>
                    <td className="p-3"></td>
                    <td className="p-3"></td>
                  </tr>
                </tbody>
              </table>
            </CardContent>
          </Card>

          {/* Bottom Summary Boxes */}
          <div className="grid grid-cols-3 gap-4">
            <div className="p-4 bg-green-50/50 rounded-xl border border-green-100">
              <h4 className="text-xs font-bold text-green-700 flex items-center mb-2"><CheckCircle2 className="h-4 w-4 mr-1.5" /> Top Completed Work</h4>
              <ul className="text-[10px] text-gray-600 list-disc pl-4 space-y-1.5 leading-relaxed">
                <li>76 Ad creatives completed for ongoing and upcoming campaigns.</li>
                <li>82 social media channel activities including posts, reels and stories.</li>
                <li>44 brand-related activities including designs and collateral.</li>
                <li>44 podcast-related activities including editing and publishing.</li>
              </ul>
            </div>
            <div className="p-4 bg-amber-50/50 rounded-xl border border-amber-100">
              <h4 className="text-xs font-bold text-amber-700 flex items-center mb-2"><AlertCircle className="h-4 w-4 mr-1.5" /> Pending / Delayed Areas</h4>
              <ul className="text-[10px] text-gray-600 list-disc pl-4 space-y-1.5 leading-relaxed">
                <li>3 social channel activities pending verification.</li>
                <li>1 brand activity pending verification.</li>
                <li>1 podcast activity pending correction.</li>
                <li>Approval pending for 2 upcoming campaign creatives.</li>
              </ul>
            </div>
            <div className="p-4 bg-red-50/50 rounded-xl border border-red-100">
              <h4 className="text-xs font-bold text-red-700 flex items-center mb-2"><AlertTriangle className="h-4 w-4 mr-1.5" /> Important Notes</h4>
              <ul className="text-[10px] text-gray-600 list-disc pl-4 space-y-1.5 leading-relaxed">
                <li>Podcast episode editing delayed due to scheduling.</li>
                <li>1 creative pending client approval.</li>
                <li>Social channel engagement slightly below target.</li>
                <li>Overall team performance is on track.</li>
              </ul>
            </div>
          </div>

        </div>

        {/* Right Column (4/12) */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          
          {/* Monthly Summary */}
          <Card className="border-0 shadow-sm rounded-xl">
            <div className="p-4 border-b"><h3 className="text-sm font-bold">Monthly Summary</h3></div>
            <CardContent className="p-0">
              <div className="divide-y">
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><UserIcon className="w-4 h-4 mr-2 text-brand-primary" /> Department</span>
                  <span className="text-xs font-bold text-gray-800">{departmentName}</span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><Calendar className="w-4 h-4 mr-2 text-red-500" /> Month</span>
                  <span className="text-xs font-bold text-gray-800">October 2026</span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><FileText className="w-4 h-4 mr-2 text-amber-500" /> Total Reports</span>
                  <span className="text-xs font-bold text-gray-800">28</span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><CheckCircle2 className="w-4 h-4 mr-2 text-green-500" /> Verified Reports</span>
                  <span className="text-xs font-bold text-gray-800">24 (85.7%)</span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><Target className="w-4 h-4 mr-2 text-green-500" /> Total Target</span>
                  <span className="text-xs font-bold text-gray-800">280</span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><TrendingUp className="w-4 h-4 mr-2 text-green-500" /> Total Achieved</span>
                  <span className="text-xs font-bold text-gray-800">246 (87.9%)</span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><AlertCircle className="w-4 h-4 mr-2 text-amber-500" /> Pending Verification</span>
                  <span className="text-xs font-bold text-gray-800">3 (10.7%)</span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <span className="text-xs flex items-center text-gray-600"><AlertTriangle className="w-4 h-4 mr-2 text-red-500" /> Correction Required</span>
                  <span className="text-xs font-bold text-gray-800">1 (3.6%)</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Key Insights */}
          <Card className="border-0 shadow-sm rounded-xl">
            <div className="p-4 border-b"><h3 className="text-sm font-bold">Key Insights</h3></div>
            <CardContent className="p-4 space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-1.5 bg-green-100 rounded-full text-green-600 mt-0.5"><ArrowUpCircle className="w-4 h-4" /></div>
                <div>
                  <h4 className="text-xs font-bold text-green-700">Best Performing Module</h4>
                  <p className="text-[10px] text-gray-600">Ad Creative (95% achievement)</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1.5 bg-amber-100 rounded-full text-amber-600 mt-0.5"><AlertCircle className="w-4 h-4" /></div>
                <div>
                  <h4 className="text-xs font-bold text-amber-700">Needs Attention</h4>
                  <p className="text-[10px] text-gray-600">Social Channels (82% achievement)</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1.5 bg-blue-100 rounded-full text-blue-600 mt-0.5"><BarChart3 className="w-4 h-4" /></div>
                <div>
                  <h4 className="text-xs font-bold text-blue-700">Highest Growth</h4>
                  <p className="text-[10px] text-gray-600">Brand (+18% vs last month)</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1.5 bg-purple-100 rounded-full text-purple-600 mt-0.5"><Star className="w-4 h-4" /></div>
                <div>
                  <h4 className="text-xs font-bold text-purple-700">Key Update</h4>
                  <p className="text-[10px] text-gray-600">Overall performance improved by 12% compared to September.</p>
                </div>
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}
