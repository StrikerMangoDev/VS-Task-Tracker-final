'use client';

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/theme";
import { ChevronRight, FileText, Clock, CheckCircle2, AlertCircle } from "lucide-react";

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  className?: string;
}

export function KpiCard({ title, value, subtitle, icon, trend, className }: KpiCardProps) {
  const { isSimple, isLuxury, isSunrise } = useTheme();

  if (isSimple) {
    let iconBg = 'bg-[#FFF0ED] text-[#DE5B49]';
    let iconElement = icon;
    if (title.toLowerCase().includes('in progress')) {
      iconBg = 'bg-[#EFF6FF] text-[#3B82F6]';
      iconElement = <Clock className="h-5 w-5 text-[#3B82F6]" />;
    } else if (title.toLowerCase().includes('complete')) {
      iconBg = 'bg-[#ECFDF5] text-[#10B981]';
      iconElement = <CheckCircle2 className="h-5 w-5 text-[#10B981]" />;
    } else if (title.toLowerCase().includes('due')) {
      iconBg = 'bg-[#FEF2F2] text-[#EF4444]';
      iconElement = <AlertCircle className="h-5 w-5 text-[#EF4444]" />;
    } else {
      iconElement = <FileText className="h-5 w-5 text-[#DE5B49]" />;
    }

    return (
      <Card className="bg-white border border-[#E8E5DF] rounded-2xl shadow-xs hover:shadow-md transition-shadow group cursor-default">
        <CardContent className="p-5 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={cn("h-12 w-12 rounded-full flex items-center justify-center shrink-0", iconBg)}>
              {iconElement}
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-1">{title}</p>
              <h3 className="text-2xl font-bold text-gray-900">{value}</h3>
            </div>
          </div>
          <div className="h-7 w-7 rounded-full border border-[#E8E5DF] flex items-center justify-center text-gray-400 group-hover:text-gray-700 transition-colors">
            <ChevronRight className="h-4 w-4" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn(
      "rounded-2xl transition-all",
      isSunrise
        ? "bg-white/95 backdrop-blur-xl border border-[#E5D3BC] shadow-[0_6px_22px_rgba(170,110,45,0.08)] text-[#1E2430]"
        : isLuxury 
          ? "bg-white/30 backdrop-blur-xl border border-white/60 shadow-lg text-gray-900" 
          : "glass-card rounded-2xl bg-transparent",
      className
    )}>
      <CardContent className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className={cn(
              "text-sm font-semibold mb-1",
              isSunrise ? "text-gray-600" : isLuxury ? "text-gray-700" : "text-muted-foreground"
            )}>{title}</p>
            <h3 className="text-2xl font-black text-gray-950">{value}</h3>
          </div>
          {icon && (
            <div className={cn(
              "h-12 w-12 rounded-full flex items-center justify-center shadow-xs",
              isSunrise
                ? "bg-amber-50 border border-amber-200/80 text-[#EA7B12]"
                : isLuxury
                  ? "bg-white/40 border border-white/60 backdrop-blur-sm"
                  : "bg-orange-50 text-[#D4AF37]"
            )}>
              {icon}
            </div>
          )}
        </div>
        {(subtitle || trend) && (
          <div className="mt-4 flex items-center text-sm">
            {trend && (
              <span className={cn("font-medium mr-2", trend.isPositive ? "text-green-600" : "text-red-600")}>
                {trend.isPositive ? "+" : "-"}{Math.abs(trend.value)}%
              </span>
            )}
            {subtitle && <span className={cn((isLuxury || isSunrise) ? "text-gray-600 font-medium" : "text-muted-foreground")}>{subtitle}</span>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
