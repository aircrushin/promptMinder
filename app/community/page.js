'use client';

import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { Users, ArrowRight, Sparkles } from 'lucide-react';
import { Header } from '@/components/landing/header';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';

const Footer = dynamic(() => import('@/components/layout/Footer'), { loading: () => <div className="h-32 bg-secondary/10" /> });

const BENEFITS = [
  { Icon: Sparkles, bg: 'bg-emerald-50 dark:bg-emerald-950/30', color: 'text-emerald-600 dark:text-emerald-300', title: '独家提示词模板', desc: '获取经过实战验证的高质量提示词模板，提升你的 AI 使用效率' },
  { Icon: Users, bg: 'bg-blue-50 dark:bg-blue-950/30', color: 'text-blue-600 dark:text-blue-300', title: '专业交流圈', desc: '与提示词工程师、AI 从业者和爱好者深度交流，拓展人脉' },
  { Icon: ArrowRight, bg: 'bg-purple-50 dark:bg-purple-950/30', color: 'text-purple-600 dark:text-purple-300', title: '最新行业动态', desc: '第一时间了解 AI 行业资讯、新模型发布和最佳实践' },
];

export default function CommunityPage() {
  const { t } = useLanguage();
  return (
    <>
      <Header />
      <main className="flex-1 bg-gradient-to-b from-slate-50/50 via-white to-slate-50/30 min-h-screen dark:from-background/50 dark:via-background dark:to-background/30">
        <div className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-50/50 via-transparent to-blue-50/30 pointer-events-none dark:from-emerald-950/30 dark:to-blue-950/30" />
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-16 relative text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm font-medium dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300">
              <Users className="w-4 h-4" />
              <span>加入我们的社区</span>
            </div>
            <h1 className="text-4xl sm:text-5xl font-bold text-slate-900 tracking-tight dark:text-foreground">
              为什么需要
              <span className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent dark:text-foreground dark:bg-none">加入社区</span>
            </h1>
            <p className="text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed dark:text-muted-foreground">
              加入 whyPrompt 知识星球，与数千名 AI 提示词爱好者一起交流、学习、成长。在这里，你可以获取最新的提示词技巧、行业资讯和独家资源。
            </p>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-24">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div className="relative group">
              <div className="absolute -inset-1 bg-gradient-to-r from-emerald-500 to-teal-500 rounded-2xl blur opacity-20 group-hover:opacity-30 transition duration-500" />
              <div className="relative bg-white rounded-2xl p-8 shadow-xl border border-slate-100 dark:bg-card dark:border-border">
                <div className="aspect-[4/3] relative rounded-xl overflow-hidden bg-slate-50 dark:bg-muted">
                  <Image src="/zsqx.jpg" alt="whyPrompt 知识星球二维码" fill className="object-contain" priority />
                </div>
                <p className="text-center text-sm text-slate-500 mt-4 dark:text-muted-foreground">微信扫码加入知识星球</p>
              </div>
            </div>

            <div className="space-y-8">
              <div className="space-y-6">
                <h2 className="text-2xl font-semibold text-slate-900 dark:text-foreground">社区权益</h2>
                <div className="space-y-4">
                  {BENEFITS.map(({ Icon, bg, color, title, desc }) => (
                    <div key={title} className="flex items-start gap-4">
                      <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${bg}`}>
                        <Icon className={`w-5 h-5 ${color}`} />
                      </div>
                      <div>
                        <h3 className="font-medium text-slate-900 dark:text-foreground">{title}</h3>
                        <p className="text-sm text-slate-600 mt-1 dark:text-muted-foreground">{desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="pt-4">
                <Link href="https://t.zsxq.com/4ZWRZ" target="_blank" rel="noopener noreferrer">
                  <Button size="lg" className="w-full sm:w-auto bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-700 hover:to-teal-600 text-white shadow-lg shadow-emerald-500/20 transition-all duration-300">
                    立即加入星球
                    <ArrowRight className="ml-2 w-4 h-4" />
                  </Button>
                </Link>
                <p className="text-sm text-slate-500 mt-3 dark:text-muted-foreground">或使用微信扫描上方二维码加入</p>
              </div>
            </div>
          </div>
        </div>
      </main>
      <Footer t={t.footer} />
    </>
  );
}
