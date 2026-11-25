'use client';

import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { 
  Calendar, CheckCircle2, AlertCircle, PlusCircle, MoreHorizontal, 
  Target, TrendingUp, AlertTriangle, PlaySquare, Camera, MessageSquare, Image as ImageIcon,
  Upload, ChevronDown
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

export default function AdCreativeClient() {
  const [activeTab, setActiveTab] = useState('Tasks');

  const tasks = [
    { id: 1, title: 'Festive Offer - Vastu Course', sub: 'Course Promotion', format: 'Image', formatColor: 'bg-pink-100 text-pink-700', platforms: [Camera, MessageSquare], channel: 'Vastu Shikhar', assignName: 'Neha Singh', time: '10:00 AM', status: 'Completed', statusColor: 'bg-green-100 text-green-700' },
    { id: 2, title: 'Webinar Reminder', sub: 'Astrology Webinar', format: 'Video', formatColor: 'bg-purple-100 text-purple-700', platforms: [PlaySquare], channel: 'Learn Vastu', assignName: 'Aman Verma', time: '12:00 PM', status: 'In Progress', statusColor: 'bg-blue-100 text-blue-700' },
    { id: 3, title: 'Client Testimonial', sub: 'Success Story', format: 'Reels', formatColor: 'bg-amber-100 text-amber-700', platforms: [Camera], channel: 'Vastu Shikhar', assignName: 'Simran Kaur', time: '02:00 PM', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
    { id: 4, title: 'Durga Puja Special', sub: 'Festival Creative', format: 'Carousel', formatColor: 'bg-green-100 text-green-700', platforms: [Camera, MessageSquare], channel: 'Vastu Tips Daily', assignName: 'Rahul Mehta', time: '04:00 PM', status: 'Pending', statusColor: 'bg-orange-100 text-orange-700' },
    { id: 5, title: 'New Product Launch', sub: 'Malyam Shop', format: 'Image', formatColor: 'bg-pink-100 text-pink-700', platforms: [Camera], channel: 'Malyam', assignName: 'Priya Sharma', time: '06:00 PM', status: 'Not Started', statusColor: 'bg-gray-100 text-gray-700' },
  ];

  const recentCreatives = [
    { title: 'Durga Puja Offer', sub: 'Instagram Post', status: 'Approved', color: 'bg-green-100 text-green-700' },
    { title: 'Vastu Course Promo', sub: 'Facebook Ad', status: 'Approved', color: 'bg-green-100 text-green-700' },
    { title: 'Webinar Reminder', sub: 'YouTube Thumbnail', status: 'In Review', color: 'bg-amber-100 text-amber-700' },
    { title: 'Client Testimonial', sub: 'Instagram Reel', status: 'Approved', color: 'bg-green-100 text-green-700' },
    { title: 'Malyam Product', sub: 'Carousel', status: 'Pending', color: 'bg-orange-100 text-orange-700' },
    { title: 'Festival Greeting', sub: 'Instagram Story', status: 'Approved', color: 'bg-green-100 text-green-700' },
  ];

  const campaignData = [
    { name: 'Course Promotion', Target: 12, Created: 11 },
    { name: 'Webinar', Target: 8, Created: 9 },
    { name: 'Festive Campaign', Target: 10, Created: 12 },
    { name: 'Product Launch', Target: 6, Created: 5 },
    { name: 'General', Target: 8, Created: 7 },
  ];

  const pieData = [
    { name: 'Static Image', value: 18, color: '#8b5cf6' },
    { name: 'Video', value: 12, color: '#ec4899' },
    { name: 'Reels/Shorts', value: 6, color: '#f59e0b' },
    { name: 'Carousel', value: 5, color: '#10b981' },
    { name: 'Others', value: 3, color: '#64748b' },
  ];

  const teamData = [
    { name: 'Neha Singh', assign: 12, comp: 11, pend: 1, pct: 92 },
    { name: 'Simran Kaur', assign: 10, comp: 9, pend: 1, pct: 90 },
    { name: 'Aman Verma', assign: 8, comp: 6, pend: 2, pct: 75 },
    { name: 'Rahul Mehta', assign: 8, comp: 7, pend: 1, pct: 87 },
    { name: 'Priya Sharma', assign: 6, comp: 5, pend: 1, pct: 83 },
  ];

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
            <span>Ad Creative</span>
          </div>
          <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E] flex items-center gap-2">
            <ImageIcon className="h-6 w-6 text-gray-700" /> Ad Creative
          </h2>
          <p className="text-[#737373]">Plan, assign and track ad creatives for campaigns, promotions and brand activities.</p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" className="h-9 font-normal text-muted-foreground bg-white">
            <Calendar className="mr-2 h-4 w-4" />
            October 2026
          </Button>
          <Button className="h-9 bg-brand-primary hover:bg-brand-hover text-white">
            <PlusCircle className="mr-2 h-4 w-4" /> Create Ad Creative
          </Button>
        </div>
      </div>

      {/* KPIs Row */}
      <div className="grid gap-4 md:grid-cols-5">
        <KpiCard title="Monthly Target" value="44" icon={<Target className="h-5 w-5 text-red-500" />} subtitle="Ad Creatives" className="border-b-4 border-b-red-500" />
        <KpiCard title="Total Created" value="44" icon={<TrendingUp className="h-5 w-5 text-green-500" />} trend={{ value: 100, isPositive: true }} className="border-b-4 border-b-green-500" />
        <KpiCard title="Approved" value="38" icon={<CheckCircle2 className="h-5 w-5 text-blue-500" />} trend={{ value: 86.4, isPositive: true }} className="border-b-4 border-b-blue-500" />
        <KpiCard title="In Review" value="4" icon={<AlertCircle className="h-5 w-5 text-amber-500" />} trend={{ value: 9.1, isPositive: true }} className="border-b-4 border-b-amber-500" />
        <KpiCard title="Rework Required" value="2" icon={<AlertTriangle className="h-5 w-5 text-red-500" />} trend={{ value: 4.5, isPositive: false }} className="border-b-4 border-b-red-500" />
      </div>

      {/* Tabs */}
      <div className="flex bg-white rounded-t-lg border-b px-2 w-full">
        {['Tasks', 'Creatives Library', 'Calendar View', 'Campaigns', 'Analytics', 'Assets & Templates'].map(tab => (
          <button 
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab 
                ? 'border-brand-primary text-brand-primary bg-brand-primary/5' 
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-6">
        
        {/* Left Column (8/12) */}
        <div className="col-span-12 lg:col-span-8 space-y-6">
          
          {/* Main Task Table */}
          <Card className="border-0 shadow-sm rounded-xl overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b bg-white">
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-bold text-[#2A2B2E]">Today&apos;s Tasks - 03 Oct 2026</h3>
                <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded text-xs font-medium">8 Tasks</span>
              </div>
              <Button className="h-7 bg-brand-primary hover:bg-brand-hover text-white text-xs">
                <PlusCircle className="mr-1.5 h-3.5 w-3.5" /> Add Task
              </Button>
            </div>
            <CardContent className="p-0 bg-white">
              <table className="w-full text-xs">
                <thead className="bg-gray-50/50 border-b">
                  <tr className="text-left text-gray-500 font-medium">
                    <th className="p-3 pl-4 w-10"><input type="checkbox" className="rounded border-gray-300" /></th>
                    <th className="p-3 w-10">#</th>
                    <th className="p-3">Campaign / Purpose</th>
                    <th className="p-3 text-center">Format</th>
                    <th className="p-3 text-center">Platform</th>
                    <th className="p-3">Channel</th>
                    <th className="p-3">Assigned To</th>
                    <th className="p-3">Due Time</th>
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
                          <div className="w-8 h-8 bg-gray-200 rounded overflow-hidden relative border">
                            <div className="absolute inset-0 bg-gradient-to-tr from-gray-400 to-gray-200"></div>
                          </div>
                          <div>
                            <p className="font-bold text-gray-800">{t.title}</p>
                            <p className="text-[10px] text-gray-500">{t.sub}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-1 rounded text-[9px] font-semibold ${t.formatColor}`}>{t.format}</span>
                      </td>
                      <td className="p-3">
                        <div className="flex items-center justify-center gap-1">
                          {t.platforms.map((Icon, i) => <Icon key={i} className="w-3.5 h-3.5 text-gray-500" />)}
                        </div>
                      </td>
                      <td className="p-3 text-gray-700">{t.channel}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <div className="w-5 h-5 rounded-full bg-gray-200 overflow-hidden text-[7px] flex items-center justify-center font-bold text-gray-600">
                            {t.assignName.substring(0, 2).toUpperCase()}
                          </div>
                          <span className="text-gray-800 font-medium">{t.assignName}</span>
                        </div>
                      </td>
                      <td className="p-3 text-gray-700 font-medium">{t.time}</td>
                      <td className="p-3 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-medium ${t.statusColor}`}>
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

          {/* Recent Creatives Gallery */}
          <Card className="border-0 shadow-sm rounded-xl overflow-hidden bg-white">
            <div className="flex justify-between items-center p-3 border-b">
              <h3 className="text-sm font-bold text-[#2A2B2E]">Recent Ad Creatives</h3>
              <a href="#" className="text-[10px] text-blue-600 hover:underline">View All</a>
            </div>
            <CardContent className="p-4 overflow-x-auto scrollbar-hide">
              <div className="flex gap-4">
                {recentCreatives.map((rc, i) => (
                  <div key={i} className="min-w-[140px]">
                    <div className="w-full h-24 bg-gray-200 rounded-md mb-2 border shadow-sm relative overflow-hidden">
                       <div className="absolute inset-0 bg-gradient-to-tr from-brand-primary/60 to-[#2A2B2E]/60 flex items-center justify-center text-white text-[10px] font-bold">Image {i+1}</div>
                    </div>
                    <h4 className="text-[11px] font-bold text-gray-800 truncate">{rc.title}</h4>
                    <p className="text-[9px] text-gray-500 mb-1">{rc.sub}</p>
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${rc.color}`}>{rc.status}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Bottom Row */}
          <div className="grid grid-cols-3 gap-6">
            
            {/* Campaign-wise Creative Count */}
            <Card className="border-0 shadow-sm rounded-xl">
              <div className="p-3 border-b bg-white"><h3 className="text-xs font-bold text-[#2A2B2E]">Campaign-wise Creative Count</h3></div>
              <CardContent className="pt-4 h-[180px] bg-white">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={campaignData} margin={{ top: 10, right: 0, left: -30, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" fontSize={8} axisLine={false} tickLine={false} />
                    <YAxis fontSize={8} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{fill: 'transparent'}} />
                    <Bar dataKey="Target" fill="#A47148" radius={[2, 2, 0, 0]} maxBarSize={12} />
                    <Bar dataKey="Created" fill="#1F2937" radius={[2, 2, 0, 0]} maxBarSize={12} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Format Distribution */}
            <Card className="border-0 shadow-sm rounded-xl">
              <div className="p-3 border-b bg-white"><h3 className="text-xs font-bold text-[#2A2B2E]">Format Distribution</h3></div>
              <CardContent className="p-3 bg-white flex flex-col items-center justify-center relative h-[180px]">
                <div className="h-full w-full absolute inset-0 flex items-center justify-center opacity-30">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={pieData} innerRadius={35} outerRadius={55} paddingAngle={2} dataKey="value" stroke="none">
                        {pieData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="w-full flex items-center h-full z-10 pl-2">
                   <div className="w-1/2 flex items-center justify-center text-center flex-col mt-4">
                     <span className="text-lg font-bold">44</span>
                     <span className="text-[7px] text-gray-500 uppercase">Total Creatives</span>
                   </div>
                   <div className="w-1/2 space-y-1.5 ml-2">
                    {pieData.map(d => (
                      <div key={d.name} className="flex items-center justify-between text-[8px]">
                        <div className="flex items-center">
                          <span className="w-1.5 h-1.5 rounded-full mr-1" style={{backgroundColor: d.color}}></span> 
                          <span className="text-gray-600 truncate max-w-[40px]">{d.name}</span>
                        </div>
                        <span className="font-bold text-gray-800">{d.value} <span className="text-gray-400 font-normal">({Math.round((d.value/44)*100)}%)</span></span>
                      </div>
                    ))}
                   </div>
                </div>
              </CardContent>
            </Card>

            {/* Team Performance */}
            <Card className="border-0 shadow-sm rounded-xl">
              <div className="flex justify-between items-center p-3 border-b bg-white">
                <h3 className="text-xs font-bold text-[#2A2B2E]">Team Performance</h3>
                <a href="#" className="text-[9px] text-blue-600 hover:underline">View All</a>
              </div>
              <CardContent className="p-0 bg-white">
                <table className="w-full text-[9px]">
                  <thead className="bg-gray-50/50 border-b">
                    <tr className="text-left text-gray-500 font-medium">
                      <th className="p-2 pl-3">Team Member</th>
                      <th className="p-2 text-center">Assigned</th>
                      <th className="p-2 text-center">Completed</th>
                      <th className="p-2 text-center">Pending</th>
                      <th className="p-2">Completion %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {teamData.map((w, i) => (
                      <tr key={i} className="hover:bg-gray-50/50">
                        <td className="p-2 pl-3">
                          <div className="flex items-center gap-1.5">
                            <div className="w-4 h-4 rounded-full bg-gray-200 overflow-hidden text-[6px] flex items-center justify-center font-bold text-gray-600">
                              {w.name.substring(0, 2).toUpperCase()}
                            </div>
                            <span className="font-semibold text-gray-800">{w.name}</span>
                          </div>
                        </td>
                        <td className="p-2 text-center text-gray-700">{w.assign}</td>
                        <td className="p-2 text-center text-gray-700">{w.comp}</td>
                        <td className="p-2 text-center text-gray-700">{w.pend}</td>
                        <td className="p-2">
                          <div className={`font-bold mb-0.5 ${w.pct >= 90 ? 'text-green-600' : 'text-amber-600'}`}>{w.pct}%</div>
                          <div className="h-1 w-full bg-gray-200 rounded-full overflow-hidden">
                            <div className={`h-full ${w.pct >= 90 ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${w.pct}%` }}></div>
                          </div>
                        </td>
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
          
          {/* Create Ad Creative Form */}
          <Card className="border-0 shadow-sm rounded-xl bg-white">
            <div className="p-4 border-b flex justify-between items-center bg-white">
              <h3 className="text-sm font-bold text-[#2A2B2E]">Create / Edit Ad Creative</h3>
              <Button variant="ghost" size="icon" className="h-6 w-6"><ChevronDown className="h-4 w-4" /></Button>
            </div>
            <CardContent className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-gray-600">Campaign Name <span className="text-red-500">*</span></label>
                  <Input placeholder="Enter campaign name" className="h-8 text-xs focus-visible:ring-brand-primary" />
                </div>
                
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Purpose <span className="text-red-500">*</span></label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs focus:ring-brand-primary"><SelectValue placeholder="Select purpose" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="promo">Promotion</SelectItem>
                      <SelectItem value="brand">Brand Awareness</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Format <span className="text-red-500">*</span></label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs focus:ring-brand-primary"><SelectValue placeholder="Select format" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="image">Static Image</SelectItem>
                      <SelectItem value="video">Video</SelectItem>
                      <SelectItem value="carousel">Carousel</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-gray-600">Platform(s) <span className="text-red-500">*</span></label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex items-center gap-1.5 text-[10px] text-gray-700 cursor-pointer"><input type="checkbox" className="rounded border-gray-300 text-brand-primary" /> <Camera className="w-3 h-3 text-pink-500"/> Instagram</label>
                    <label className="flex items-center gap-1.5 text-[10px] text-gray-700 cursor-pointer"><input type="checkbox" className="rounded border-gray-300 text-brand-primary" /> <MessageSquare className="w-3 h-3 text-blue-500"/> Facebook</label>
                    <label className="flex items-center gap-1.5 text-[10px] text-gray-700 cursor-pointer"><input type="checkbox" className="rounded border-gray-300 text-brand-primary" /> <PlaySquare className="w-3 h-3 text-red-500"/> YouTube</label>
                    <label className="flex items-center gap-1.5 text-[10px] text-gray-700 cursor-pointer"><input type="checkbox" className="rounded border-gray-300 text-brand-primary" /> <MessageSquare className="w-3 h-3 text-blue-700"/> LinkedIn</label>
                    <label className="flex items-center gap-1.5 text-[10px] text-gray-700 cursor-pointer"><input type="checkbox" className="rounded border-gray-300 text-brand-primary" /> <MessageSquare className="w-3 h-3 text-gray-900"/> X (Twitter)</label>
                    <label className="flex items-center gap-1.5 text-[10px] text-gray-700 cursor-pointer"><input type="checkbox" className="rounded border-gray-300 text-brand-primary" /> <MoreHorizontal className="w-3 h-3 text-gray-500"/> Others</label>
                  </div>
                </div>

                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Channel <span className="text-red-500">*</span></label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs focus:ring-brand-primary"><SelectValue placeholder="Select channel" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="vs">Vastu Shikhar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Assign To <span className="text-red-500">*</span></label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs focus:ring-brand-primary"><SelectValue placeholder="Select team member" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="neha">Neha Singh</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Due Date <span className="text-red-500">*</span></label>
                  <div className="relative">
                    <Calendar className="absolute left-2.5 top-2 h-3.5 w-3.5 text-gray-400" />
                    <Input defaultValue="03 Oct 2026" className="h-8 text-xs pl-8 focus-visible:ring-brand-primary" />
                  </div>
                </div>
                <div className="space-y-1.5 col-span-1">
                  <label className="text-[10px] font-semibold text-gray-600">Due Time <span className="text-red-500">*</span></label>
                  <Select>
                    <SelectTrigger className="h-8 text-xs focus:ring-brand-primary"><SelectValue placeholder="Select time" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="10am">10:00 AM</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-gray-600">Reference / Brief</label>
                  <Textarea placeholder="Enter creative brief or reference link..." className="min-h-[60px] text-xs resize-none focus-visible:ring-brand-primary" />
                </div>
                
                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-gray-600">Attach Files</label>
                  <div className="h-10 border border-dashed rounded-md flex items-center justify-center gap-1.5 text-[10px] text-blue-600 cursor-pointer bg-blue-50/50 hover:bg-blue-50">
                    <Upload className="h-3 w-3" /> Upload files
                  </div>
                </div>
              </div>
              
              <div className="flex gap-3 pt-4">
                <Button variant="outline" className="flex-1 h-9 text-xs font-semibold bg-white border-gray-300">Cancel</Button>
                <Button className="flex-1 h-9 text-xs font-semibold bg-brand-primary hover:bg-brand-hover text-white shadow-md">Create Task</Button>
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}
