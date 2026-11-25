'use client';

import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PlusCircle, Search, MoreHorizontal, Shield, Mail } from 'lucide-react';
import { Input } from '@/components/ui/input';

export default function UsersClient({ initialUsers }: { initialUsers: any[], departments?: any[], roles?: any[] }) {
  const [users] = useState(initialUsers);
  
  return (
    <div className="space-y-6 max-w-[1200px] mx-auto pb-12">
      <div className="flex justify-between items-start">
        <div>
          <h2 className="text-[#2A2B2E]xl font-bold tracking-tight text-[#2A2B2E]">User Management</h2>
          <p className="text-[#737373]">Manage system users, assign roles, and map users to departments.</p>
        </div>
        <Button className="h-9 bg-brand-primary hover:bg-brand-hover text-white">
          <PlusCircle className="mr-2 h-4 w-4" /> Add User
        </Button>
      </div>

      <Card className="border-0 shadow-sm rounded-xl overflow-hidden">
        <div className="p-4 border-b bg-white flex items-center justify-between">
          <div className="relative w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <Input placeholder="Search users..." className="pl-9 h-9" />
          </div>
          <div className="flex gap-2 text-sm text-gray-500">
            <span>Total Users: {users.length}</span>
          </div>
        </div>
        
        <CardContent className="p-0 bg-white">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50/50 border-b">
              <tr className="text-gray-500 font-medium">
                <th className="p-4 w-10"><input type="checkbox" className="rounded border-gray-300" /></th>
                <th className="p-4">Name & Email</th>
                <th className="p-4">Role</th>
                <th className="p-4">Department</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {users.map(user => (
                <tr key={user.id} className="hover:bg-gray-50/50">
                  <td className="p-4"><input type="checkbox" className="rounded border-gray-300" /></td>
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center font-bold text-gray-600">
                        {user.name.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-bold text-gray-900">{user.name}</div>
                        <div className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                          <Mail className="h-3 w-3" /> {user.email}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-1.5">
                      <Shield className="h-4 w-4 text-brand-primary" />
                      <span className="font-medium text-gray-700">{user.role?.name?.replace('_', ' ')}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    {user.department ? (
                      <span className="text-gray-700 font-medium">{user.department.name}</span>
                    ) : (
                      <span className="text-gray-400 italic">No department</span>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${user.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {user.status}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    <Button variant="ghost" size="icon" className="h-8 w-8"><MoreHorizontal className="h-4 w-4 text-gray-500" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          
          {users.length === 0 && (
            <div className="p-12 text-center text-gray-500 bg-gray-50 border-t border-dashed">
              No users found.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
