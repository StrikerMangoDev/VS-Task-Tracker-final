'use client';

import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { format, addDays, subDays } from 'date-fns';
import { 
  Calendar, PlusCircle, MoreHorizontal, 
  PlaySquare, Camera, MessageSquare, LayoutDashboard, ChevronLeft, ChevronRight,
  ExternalLink, Upload
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';

export default function SocialChannelsClient() {
  const [activeTab, setActiveTab] = useState('Tasks');
  const today = new Date('2026-10-03'); // Mock date for the screenshot

  const channels = [
    { name: 'Vastu Shikhar (YouTube)', icon: PlaySquare, color: 'text-red-500', pending: 24, active: true },
    { name: 'Learn Vastu (YouTube)', icon: PlaySquare, color: 'text-red-500', pending: 18, active: false },
    { name: 'Vastu Official (Instagram)', icon: Camera, color: 'text-pink-500', pending: 12, active: false },
    { name: 'Vastu Tips Daily (Instagram)', icon: Camera, color: 'text-pink-500', pending: 10, active: false },
    { name: 'Vastu Shikhar (Facebook)', icon: MessageSquare, color: 'text-blue-500', pending: 8, active: false },
    { name: 'Vastu Shikhar (Facebook)', icon: MessageSquare, color: 'text-blue-500', pending: 6, active: false },
  ];

  const tasks = [
    { id: 1, title: 'North Direction Vastu Remedies', sub: 'Script finalization', type: 'Script', typeColor: 'bg-pink-100 text-pink-700', time: '10:00 AM', assignName: 'Rahul Mehta', assignRole: 'Content Writer', status: 'Completed', statusColor: 'bg-green-100 text-green-700' },
    { id: 2, title: 'Video Shoot - Case Study (Home)', sub: 'Shoot at studio', type: 'Video Shoot', typeColor: 'bg-purple-100 text-purple-700', time: '12:00 PM', assignName: 'Aman Verma', assignRole: 'Video Editor', status: 'In Progress', statusColor: 'bg-blue-100 text-blue-700' },
    { id: 3, title: 'Thumbnail Design', sub: 'North Direction Remedies', type: 'Thumbnail', typeColor: 'bg-amber-100 text-amber-700', time: '02:00 PM', assignName: 'Neha Singh', assignRole: 'Graphic Designer', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
    { id: 4, title: 'Video Editing', sub: '10 Common Vastu Mistakes', type: 'Editing', typeColor: 'bg-green-100 text-green-700', time: '05:00 PM', assignName: 'Simran Kaur', assignRole: 'Video Editor', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
    { id: 5, title: 'Description + Tags + SEO', sub: 'Optimize for search', type: 'SEO', typeColor: 'bg-blue-100 text-blue-700', time: '06:30 PM', assignName: 'Priya Sharma', assignRole: 'Content Manager', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
    { id: 6, title: 'Community Post', sub: 'Poll: Which direction is best?', type: 'Community', typeColor: 'bg-purple-100 text-purple-700', time: '08:00 PM', assignName: 'Karan Gupta', assignRole: 'Social Media Exec', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
  ];

  const upcomingTasks = [
    { date: '04 Oct 2026', task: 'Video: Kitchen Vastu', type: 'Video', typeColor: 'bg-pink-100 text-pink-700', assign: 'Aman Verma', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
    { date: '04 Oct 2026', task: 'Thumbnail: Kitchen Vastu', type: 'Thumbnail', typeColor: 'bg-amber-100 text-amber-700', assign: 'Neha Singh', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
    { date: '05 Oct 2026', task: 'Reel: Vastu Fact', type: 'Shorts', typeColor: 'bg-green-100 text-green-700', assign: 'Simran Kaur', status: 'Not Started', statusColor: 'bg-gray-100 text-gray-700' },
    { date: '06 Oct 2026', task: 'Live Session Promotion', type: 'Promotion', typeColor: 'bg-purple-100 text-purple-700', assign: 'Priya Sharma', status: 'Not Started', statusColor: 'bg-gray-100 text-gray-700' },
  ];

  const teamWorkload = [
    { name: 'Rahul Mehta', role: 'Content Writer', total: 5, completed: 3, pending: 2, inProgress: 0 },
    { name: 'Aman Verma', role: 'Video Editor', total: 6, completed: 2, pending: 3, inProgress: 1 },
    { name: 'Neha Singh', role: 'Graphic Designer', total: 4, completed: 1, pending: 3, inProgress: 0 },
    { name: 'Simran Kaur', role: 'Video Editor', total: 4, completed: 1, pending: 2, inProgress: 1 },
    { name: 'Karan Gupta', role: 'Social Media Exec', total: 3, completed: 0, pending: 3, inProgress: 0 },
  ];

  const pieData = [
    { name: 'Completed', value: 2, color: '#10b981' },
    { name: 'In Progress', value: 1, color: '#3b82f6' },
    { name: 'Pending', value: 3, color: '#f59e0b' },
    { name: 'Not Started', value: 0, color: '#9ca3af' },
  ];

  // Generate 7 days centered around today
  const dates = Array.from({ length: 7 }).map((_, i) => subDays(addDays(today, i), 5));

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12">
      {/* Header */}
      <div className="flex justify-between items-start">
        <div>
          <div className="flex items-center text-sm text-[#737373] mb-2">
            <span className="text-[#D4AF37] font-medium">Home</span>
            <span className="mx-2">&gt;</span>
            <span className="text-[#D4AF37] font-medium">Social Media</span>
            <span className="mx-2">&gt;</span>
            <span>Social Channels</span>
          </div>
          <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E] flex items-center gap-2">
            <LayoutDashboard className="h-6 w-6 text-gray-700" /> Social Channels
          </h2>
          <p className="text-[#737373]">Manage channel-wise content tasks, assign to team members and track daily progress.</p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" className="h-9 font-normal text-muted-foreground bg-white">
            <Calendar className="mr-2 h-4 w-4" />
            03 Oct 2026 (Sat)
          </Button>
          <div className="flex items-center gap-1 border rounded-md p-1 bg-white">
            <Button variant="ghost" size="icon" className="h-7 w-7"><ChevronLeft className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" className="h-7 w-7"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </div>

      {/* Channel Cards Row */}
      <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-hide">
        {channels.map((ch, i) => (
          <div key={i} className={`flex flex-col items-center justify-center min-w-[180px] p-3 rounded-lg cursor-pointer border shadow-sm transition-colors ${ch.active ? 'bg-amber-50/80 border-brand-primary' : 'bg-white hover:bg-gray-50'}`}>
            <div className="flex items-center gap-2 mb-1">
              <ch.icon className={`h-5 w-5 ${ch.color}`} />
              <span className="text-xs font-bold text-gray-800 text-center">{ch.name.split(' (')[0]} <br/> <span className="text-gray-500 font-normal">({ch.name.split(' (')[1]}</span></span>
            </div>
            <span className="text-[10px] text-gray-500">{ch.pending} Pending</span>
          </div>
        ))}
        <div className="flex flex-col items-center justify-center min-w-[180px] p-3 rounded-lg cursor-pointer border border-dashed bg-gray-50 hover:bg-gray-100">
          <PlusCircle className="h-5 w-5 text-gray-400 mb-1" />
          <span className="text-xs font-bold text-gray-600">Add Channel</span>
        </div>
      </div>

      {/* Selected Channel Header & Tabs */}
      <div className="bg-white rounded-lg border shadow-sm p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-black rounded flex items-center justify-center text-white text-[8px] text-center font-bold">
            VASTU<br/>SHIKHAR
          </div>
          <div>
            <h3 className="font-bold text-gray-900 flex items-center gap-2">
              Vastu Shikhar - YouTube
            </h3>
            <p className="text-xs text-gray-500">@VastuShikhar • 2,23,483 Subscribers</p>
          </div>
        </div>
        
        <div className="flex gap-2">
          {['Tasks', 'Content Calendar', 'Performance', 'Team', 'Settings'].map(tab => (
            <button key={tab} className={`px-4 py-1.5 text-xs font-medium rounded-md ${activeTab === tab ? 'bg-brand-primary/10 text-brand-primary' : 'text-gray-600 hover:bg-gray-100'}`} onClick={() => setActiveTab(tab)}>
              {tab}
            </button>
          ))}
        </div>

        <Button variant="outline" className="h-8 text-xs bg-white">
          View Channel <ExternalLink className="ml-2 h-3 w-3" />
        </Button>
      </div>

      {/* Date Navigator */}
      <div className="flex items-center justify-between border-b pb-4">
        <div className="flex gap-4">
          {dates.map((d, i) => {
            const isToday = i === 5; // 03 Oct
            return (
              <div key={i} className={`flex flex-col items-center justify-center w-20 py-2 rounded-md cursor-pointer ${isToday ? 'bg-brand-primary/20' : 'hover:bg-gray-50'}`}>
                <span className={`text-[10px] uppercase font-semibold ${isToday ? 'text-gray-800' : 'text-gray-500'}`}>{format(d, 'EEE')}</span>
                <span className={`text-sm font-bold ${isToday ? 'text-gray-900' : 'text-gray-700'}`}>{format(d, 'dd MMM')}</span>
                <span className="text-[10px] text-gray-500">({i + 2})</span>
              </div>
            );
          })}
        </div>
        <Button variant="outline" size="icon" className="h-8 w-8"><Calendar className="h-4 w-4" /></Button>
      </div>

      <div className="grid grid-cols-12 gap-6">
        
        {/* Left Area (8 cols) */}
        <div className="col-span-12 lg:col-span-8 space-y-6">
          
          {/* Main Task Table */}
          <Card className="border-0 shadow-sm rounded-xl overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b bg-white">
              <h3 className="text-lg font-bold text-[#2A2B2E]">Tasks for 03 Oct 2026 (Vastu Shikhar - YouTube)</h3>
              <Button className="h-8 bg-brand-primary hover:bg-brand-hover text-white text-xs">
                <PlusCircle className="mr-1.5 h-3.5 w-3.5" /> Add Task
              </Button>
            </div>
            <CardContent className="p-0 bg-white">
              <table className="w-full text-xs">
                <thead className="bg-gray-50/50 border-b">
                  <tr className="text-left text-gray-500 font-medium">
                    <th className="p-3 pl-4 w-10"><input type="checkbox" className="rounded border-gray-300" /></th>
                    <th className="p-3 w-10">#</th>
                    <th className="p-3">Task</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Due Time</th>
                    <th className="p-3">Assigned To</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-gray-50/50">
                      <td className="p-3 pl-4"><input type="checkbox" className="rounded border-gray-300" /></td>
                      <td className="p-3 text-gray-500">{t.id}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-7 bg-gray-200 rounded overflow-hidden relative">
                            {/* Dummy thumbnail image box */}
                            <div className="absolute inset-0 bg-gradient-to-tr from-gray-400 to-gray-200"></div>
                          </div>
                          <div>
                            <p className="font-bold text-gray-800">{t.title}</p>
                            <p className="text-[10px] text-gray-500">{t.sub}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-1 rounded text-[10px] font-medium ${t.typeColor}`}>{t.type}</span>
                      </td>
                      <td className="p-3 font-medium text-gray-700">{t.time}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-gray-200 overflow-hidden text-[8px] flex items-center justify-center font-bold text-gray-600">
                            {t.assignName.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-gray-800">{t.assignName}</p>
                            <p className="text-[9px] text-gray-500">{t.assignRole}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium ${t.statusColor}`}>
                          <div className={`w-1.5 h-1.5 rounded-full ${t.statusColor.replace('bg-', 'bg-').replace('100', '500').split(' ')[0]}`}></div>
                          {t.status}
                        </span>
                      </td>
                      <td className="p-3 text-gray-400">
                        <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-4 w-4" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {/* Bottom Two Tables Row */}
          <div className="grid grid-cols-2 gap-6">
            
            {/* Upcoming Tasks */}
            <Card className="border-0 shadow-sm rounded-xl overflow-hidden">
              <div className="flex justify-between items-center p-3 border-b bg-white">
                <h3 className="text-sm font-bold text-[#2A2B2E]">Upcoming Tasks (Next 7 Days)</h3>
                <a href="#" className="text-[10px] text-blue-600 hover:underline">View All</a>
              </div>
              <CardContent className="p-0 bg-white">
                <table className="w-full text-[10px]">
                  <thead className="bg-gray-50/50 border-b">
                    <tr className="text-left text-gray-500 font-medium">
                      <th className="p-2 pl-3">Date</th>
                      <th className="p-2">Task</th>
                      <th className="p-2">Type</th>
                      <th className="p-2">Assigned To</th>
                      <th className="p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {upcomingTasks.map((t, i) => (
                      <tr key={i} className="hover:bg-gray-50/50">
                        <td className="p-2 pl-3 font-medium text-blue-600">{t.date}</td>
                        <td className="p-2 text-gray-800 font-medium">{t.task}</td>
                        <td className="p-2"><span className={`px-1.5 py-0.5 rounded ${t.typeColor}`}>{t.type}</span></td>
                        <td className="p-2 font-medium text-gray-700">{t.assign}</td>
                        <td className="p-2"><span className={`px-1.5 py-0.5 rounded font-medium ${t.statusColor}`}>{t.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {/* Team Workload */}
            <Card className="border-0 shadow-sm rounded-xl overflow-hidden">
              <div className="flex justify-between items-center p-3 border-b bg-white">
                <h3 className="text-sm font-bold text-[#2A2B2E]">Team Workload (Vastu Shikhar - YouTube)</h3>
                <a href="#" className="text-[10px] text-blue-600 hover:underline">View All</a>
              </div>
              <CardContent className="p-0 bg-white">
                <table className="w-full text-[10px]">
                  <thead className="bg-gray-50/50 border-b">
                    <tr className="text-left text-gray-500 font-medium">
                      <th className="p-2 pl-3">Team Member</th>
                      <th className="p-2">Role</th>
                      <th className="p-2 text-center">Total Tasks</th>
                      <th className="p-2 text-center">Completed</th>
                      <th className="p-2 text-center">Pending</th>
                      <th className="p-2 text-center">In Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {teamWorkload.map((w, i) => (
                      <tr key={i} className="hover:bg-gray-50/50">
                        <td className="p-2 pl-3">
                          <div className="flex items-center gap-1.5">
                            <div className="w-5 h-5 rounded-full bg-gray-200 overflow-hidden text-[7px] flex items-center justify-center font-bold text-gray-600">
                              {w.name.substring(0, 2).toUpperCase()}
                            </div>
                            <span className="font-semibold text-gray-800">{w.name}</span>
                          </div>
                        </td>
                        <td className="p-2 text-gray-500">{w.role}</td>
                        <td className="p-2 text-center font-bold">{w.total}</td>
                        <td className="p-2 text-center text-gray-700">{w.completed}</td>
                        <td className="p-2 text-center text-gray-700">{w.pending}</td>
                        <td className="p-2 text-center text-gray-700">{w.inProgress}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

          </div>
        </div>

        {/* Right Area (4 cols) */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          
          {/* Summary Chart */}
          <Card className="border-0 shadow-sm rounded-xl">
            <div className="p-4 border-b bg-white"><h3 className="text-sm font-bold">Today&apos;s Summary (03 Oct 2026)</h3></div>
            <CardContent className="p-4 bg-white flex items-center justify-between">
              <div className="h-24 w-24 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} innerRadius={25} outerRadius={40} paddingAngle={2} dataKey="value" stroke="none">
                      {pieData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-lg font-bold">6</span>
                  <span className="text-[7px] text-gray-500 uppercase">Total Tasks</span>
                </div>
              </div>
              <div className="space-y-2 flex-1 ml-4">
                {pieData.map(d => (
                  <div key={d.name} className="flex items-center justify-between text-[10px]">
                    <div className="flex items-center">
                      <span className="w-2 h-2 rounded-full mr-2" style={{backgroundColor: d.color}}></span> 
                      <span className="text-gray-600">{d.name}</span>
                    </div>
                    <span className="font-bold">{d.value}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Create Task Form */}
          <Card className="border-0 shadow-sm rounded-xl bg-white">
            <div className="p-4 border-b flex justify-between items-center bg-gray-50/30">
              <h3 className="text-sm font-bold">Create / Edit Task</h3>
              <Button variant="ghost" size="icon" className="h-6 w-6"><span className="text-lg leading-none">&times;</span></Button>
            </div>
            <CardContent className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Task Title</label>
                  <Input placeholder="Enter task title" className="h-8 text-xs" />
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Task Type</label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select type" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="script">Script</SelectItem>
                      <SelectItem value="video">Video Shoot</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-gray-600">Description</label>
                  <Textarea placeholder="Enter task description..." className="min-h-[60px] text-xs resize-none" />
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Due Date</label>
                  <div className="relative">
                    <Calendar className="absolute left-2.5 top-2 h-3.5 w-3.5 text-gray-400" />
                    <Input defaultValue="03 Oct 2026" className="h-8 text-xs pl-8" />
                  </div>
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Due Time</label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select time" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="10am">10:00 AM</SelectItem>
                      <SelectItem value="12pm">12:00 PM</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Assign To</label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select team member" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="rahul">Rahul Mehta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Status</label>
                  <Select defaultValue="not_started">
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="not_started">
                        <span className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-gray-400"></span> Not Started</span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Related Channel</label>
                  <Input defaultValue="Vastu Shikhar - YouTube" className="h-8 text-[10px] bg-gray-50 text-gray-500" readOnly />
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Attachments</label>
                  <div className="h-8 border border-dashed rounded-md flex items-center justify-center gap-1.5 text-[10px] text-blue-600 cursor-pointer bg-blue-50/50 hover:bg-blue-50">
                    <Upload className="h-3 w-3" /> Upload file
                  </div>
                </div>
              </div>
              
              <div className="flex gap-2 pt-4">
                <Button variant="outline" className="flex-1 h-8 text-xs bg-white">Cancel</Button>
                <Button className="flex-1 h-8 text-xs bg-brand-primary hover:bg-brand-hover text-white">Save Task</Button>
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}
