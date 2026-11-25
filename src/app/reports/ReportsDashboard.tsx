'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { format } from 'date-fns';
import { Eye, Edit, Trash2, Calendar, LayoutDashboard, FileText, UploadCloud, RefreshCw } from 'lucide-react';

export default function ReportsDashboard({ initialReports, modules, departmentName }: any) {
  const [reports] = useState(initialReports);
  const [selectedModule, setSelectedModule] = useState<string>('');
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState(false);

  const activeModule = modules.find((m: any) => m.id === selectedModule) || modules[0];

  const handleFieldChange = (fieldName: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [fieldName]: value
    }));
  };

  const handleSubmit = async (status: string) => {
    if (!activeModule) return;
    setSubmitting(true);
    try {
      const entries = [{
        moduleId: activeModule.id,
        fieldValues: formData
      }];

      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportDate: new Date().toISOString(),
          entries,
          status
        })
      });

      if (res.ok) {
        window.location.reload();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to submit report');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'VERIFIED': return 'bg-green-100 text-green-700';
      case 'SUBMITTED': return 'bg-green-100 text-green-700';
      case 'DRAFT': return 'bg-amber-100 text-amber-700';
      case 'CORRECTION_REQUIRED': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center text-sm text-[#737373] mb-2">
          <span className="text-[#D4AF37] font-medium">Home</span>
          <span className="mx-2">&gt;</span>
          <span>My Reports</span>
        </div>
        <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E]">My Daily Reports</h2>
        <p className="text-[#737373]">View and manage your daily work reports.</p>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 md:grid-cols-4">
        <KpiCard title="Total Reports" value={reports.length} icon={<LayoutDashboard className="h-5 w-5" />} trend={{ value: 20, isPositive: true }} subtitle="This Month" />
        <KpiCard title="Submitted" value={reports.filter((r:any) => r.status === 'SUBMITTED').length} icon={<FileText className="h-5 w-5 text-green-500" />} />
        <KpiCard title="In Progress" value={reports.filter((r:any) => r.status === 'DRAFT').length} icon={<FileText className="h-5 w-5 text-amber-500" />} />
        <KpiCard title="Pending" value={reports.filter((r:any) => r.status === 'CORRECTION_REQUIRED').length} icon={<FileText className="h-5 w-5 text-red-500" />} />
      </div>

      {/* Filters Row */}
      <div className="flex gap-4 items-center bg-white p-3 rounded-lg shadow-sm border">
        <div className="flex-1 flex gap-3">
          <Button variant="outline" className="justify-start text-left font-normal text-muted-foreground w-[220px]">
            <Calendar className="mr-2 h-4 w-4" />
            {format(new Date(), 'dd MMM yyyy')} - {format(new Date(), 'dd MMM yyyy')}
          </Button>
          <Select defaultValue={departmentName}>
            <SelectTrigger className="w-[180px]"><SelectValue placeholder="Department" /></SelectTrigger>
            <SelectContent><SelectItem value={departmentName}>{departmentName}</SelectItem></SelectContent>
          </Select>
          <Select>
            <SelectTrigger className="w-[180px]"><SelectValue placeholder="All Modules" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All Modules</SelectItem></SelectContent>
          </Select>
          <Select>
            <SelectTrigger className="w-[180px]"><SelectValue placeholder="All Status" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All Status</SelectItem></SelectContent>
          </Select>
        </div>
        <Button variant="outline" className="text-gray-600">
          <RefreshCw className="mr-2 h-4 w-4" /> Reset
        </Button>
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Left Column - Table */}
        <div className="col-span-12 lg:col-span-8">
          <Card className="border-0 shadow-sm rounded-xl h-full">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg">Daily Reports ({reports.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr className="text-left text-gray-500 font-medium">
                      <th className="p-3 pl-4">#</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Module</th>
                      <th className="p-3">Work Completed</th>
                      <th className="p-3">Submitted By</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right pr-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((report: any, index: number) => {
                      const entry = report.entries[0];
                      let fieldVals: any = {};
                      try { fieldVals = JSON.parse(entry.fieldValues); } catch {}
                      
                      return (
                        <tr key={report.id} className="border-b last:border-0 hover:bg-gray-50/50">
                          <td className="p-3 pl-4 text-gray-500">{index + 1}</td>
                          <td className="p-3">{format(new Date(report.reportDate), 'dd MMM yyyy')}</td>
                          <td className="p-3">
                            <span className="bg-red-50 text-red-600 px-2 py-1 rounded-md text-xs font-medium">
                              {entry?.module?.name || 'Unknown'}
                            </span>
                          </td>
                          <td className="p-3 max-w-[200px] truncate" title={fieldVals['Work Completed']}>
                            {fieldVals['Work Completed'] || '-'}
                          </td>
                          <td className="p-3">{report.user?.name.split(' ')[0]}</td>
                          <td className="p-3">
                            <span className={`px-2 py-1 rounded-full text-xs font-medium flex items-center w-fit ${getStatusColor(report.status)}`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5"></span>
                              {report.status === 'DRAFT' ? 'In Progress' : report.status === 'SUBMITTED' ? 'Completed' : report.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="p-3 pr-4 text-right">
                            <div className="flex justify-end gap-2">
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-[#4A3B32]"><Eye className="h-4 w-4" /></Button>
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-[#D4AF37]"><Edit className="h-4 w-4" /></Button>
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-red-500"><Trash2 className="h-4 w-4" /></Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column - Form */}
        <div className="col-span-12 lg:col-span-4">
          <Card className="border-0 shadow-sm rounded-xl">
            <CardHeader className="bg-gray-50/50 border-b pb-4">
              <CardTitle className="text-lg">Add New Daily Report</CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-gray-500">Date <span className="text-red-500">*</span></Label>
                  <Button variant="outline" className="w-full justify-start text-left font-normal h-9">
                    <Calendar className="mr-2 h-4 w-4 text-gray-400" />
                    {format(new Date(), 'dd MMM yyyy')}
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-gray-500">Department <span className="text-red-500">*</span></Label>
                  <Select defaultValue={departmentName}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={departmentName}>{departmentName}</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-medium text-gray-500">Module <span className="text-red-500">*</span></Label>
                <Select value={selectedModule || (modules[0]?.id)} onValueChange={setSelectedModule}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select Module" /></SelectTrigger>
                  <SelectContent>
                    {modules.map((m: any) => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {activeModule?.fields.map((field: any) => (
                <div key={field.id} className="space-y-2">
                  <Label className="text-xs font-medium text-gray-500">{field.name} {field.isRequired && <span className="text-red-500">*</span>}</Label>
                  {field.type === 'TEXTAREA' ? (
                    <Textarea 
                      className="resize-none focus-visible:ring-[#D4AF37]" 
                      rows={3}
                      placeholder={`Enter ${field.name.toLowerCase()}...`}
                      onChange={e => handleFieldChange(field.name, e.target.value)}
                    />
                  ) : field.type === 'NUMBER' ? (
                    <Input 
                      type="number" 
                      className="h-9 focus-visible:ring-[#D4AF37]" 
                      onChange={e => handleFieldChange(field.name, Number(e.target.value))}
                    />
                  ) : (
                    <Input 
                      className="h-9 focus-visible:ring-[#D4AF37]" 
                      onChange={e => handleFieldChange(field.name, e.target.value)}
                    />
                  )}
                </div>
              ))}

              <div className="space-y-2">
                <Label className="text-xs font-medium text-gray-500">Attach Files / Documents</Label>
                <div className="border-2 border-dashed rounded-lg p-6 flex flex-col items-center justify-center text-center hover:bg-gray-50 cursor-pointer transition-colors">
                  <UploadCloud className="h-8 w-8 text-gray-400 mb-2" />
                  <p className="text-sm font-medium text-[#2A2B2E]">Drag & drop files here or click to upload</p>
                  <p className="text-xs text-gray-500 mt-1">PDF, DOC, XLS, CSV (Max 10 MB)</p>
                </div>
              </div>

              <div className="flex gap-3 pt-4 border-t mt-6">
                <Button 
                  variant="outline" 
                  className="w-full text-gray-700" 
                  onClick={() => handleSubmit('DRAFT')}
                  disabled={submitting}
                >
                  Save as Draft
                </Button>
                <Button 
                  className="w-full bg-brand-primary hover:bg-brand-hover text-white" 
                  onClick={() => handleSubmit('SUBMITTED')}
                  disabled={submitting}
                >
                  Submit Report
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
