import { motion } from 'framer-motion';
import { Newspaper, TrendingUp as TrendingUpIcon2, TrendingDown as TrendingDownIcon2, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { ITimeNews } from '@/data/forex-trading';

/** 市场快讯面板：随模拟时间推进展示已触发的新闻事件。 */
export default function NewsPanel({
  displayedNews,
  simStarted,
}: {
  displayedNews: ITimeNews[];
  simStarted: boolean;
}) {
  return (
    <Card className="border-border/40 bg-card/80 backdrop-blur-sm shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <div className="size-9 rounded-lg bg-gradient-to-br from-amber-500/20 to-orange-500/20 text-amber-300 flex items-center justify-center">
            <Newspaper className="size-5" />
          </div>
          <div>
            <CardTitle className="text-base font-semibold">市场快讯</CardTitle>
            <p className="text-xs text-muted-foreground">
              随模拟时间推进，大事件实时推送
            </p>
          </div>
        </div>
        {displayedNews.length > 0 && (
          <Badge variant="outline" className="text-[10px] text-amber-200 border-amber-400/30 bg-amber-400/10">
            {displayedNews.length} 条快讯
          </Badge>
        )}
      </CardHeader>
      <CardContent className="pt-2">
        {displayedNews.length === 0 ? (
          <div className="text-center py-8 text-xs text-muted-foreground">
            {simStarted ? (
              <>
                <Newspaper className="size-8 mx-auto mb-2 opacity-30" />
                暂无重大新闻，市场保持平静...
              </>
            ) : (
              <>开始模拟后，大事件将随时间推进陆续推送</>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {displayedNews.map((news, idx) => (
              <motion.div
                key={news.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05 }}
                className={`p-3 rounded-lg border text-xs ${
                  news.impact === 'bullish'
                    ? 'bg-rose-500/5 border-rose-400/30'
                    : news.impact === 'bearish'
                      ? 'bg-emerald-500/5 border-emerald-400/30'
                      : 'bg-muted/30 border-border/40'
                }`}
              >
                <div className="flex items-start gap-2">
                  <div className={`shrink-0 mt-0.5 ${
                    news.impact === 'bullish' ? 'text-rose-300' :
                    news.impact === 'bearish' ? 'text-emerald-300' : 'text-muted-foreground'
                  }`}>
                    {news.impact === 'bullish' && <TrendingUpIcon2 className="size-4" />}
                    {news.impact === 'bearish' && <TrendingDownIcon2 className="size-4" />}
                    {news.impact === 'neutral' && <Zap className="size-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-foreground text-sm">
                      {news.headline}
                    </div>
                    <p className="text-muted-foreground mt-0.5 leading-relaxed">
                      {news.summary}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 text-[10px] text-muted-foreground">
                      <span className="text-amber-300">📡 {news.source}</span>
                      <span>·</span>
                      <span>第 {news.dayOffset} 天</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}