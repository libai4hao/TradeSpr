import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, AlertTriangle, Sparkles } from 'lucide-react';
import TradeCard from './forex/TradeCard';
import NewsPanel from './forex/NewsPanel';
import ForexDialogs from './forex/ForexDialogs';
import type { ForexSimulationController } from './forex/useForexSimulation';

export interface ForexTradingSectionProps {
  ctrl: ForexSimulationController;
  simStarted: boolean;
  isRunning: boolean;
  isTimeTraveling: boolean;
  initialBalance: number;
  onInitialBalanceChange: (val: number) => void;
  onPauseSimulation: () => void;
}

/**
 * FX 模拟 Tab：仅负责组合（Toast / 氛围提示 / 交易卡 / 快讯 / 风险提示 / 弹窗）。
 * 状态机由 ForexSimulationHost 持有，本组件只消费 ctrl；切 Tab 不会卸载状态。
 */
export default function ForexTradingSection(props: ForexTradingSectionProps) {
  const { ctrl } = props;
  const { toast, moodToast, musicEnabled } = ctrl;

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="relative space-y-4"
    >
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium flex items-center gap-2 ${
              toast.type === 'success'
                ? 'bg-emerald-500 text-white'
                : 'bg-rose-500 text-white'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle className="size-4" />
            ) : (
              <AlertTriangle className="size-4" />
            )}
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 时间线氛围提示 */}
      <AnimatePresence>
        {moodToast && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-5 py-3 rounded-xl shadow-lg bg-gradient-to-r from-primary/15 via-background to-accent/20 border border-primary/20 backdrop-blur-md max-w-sm"
          >
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="size-4 text-primary" />
              <span className="text-sm font-semibold text-foreground">
                {moodToast.text}
              </span>
            </div>
            {moodToast.musicName && (
              <div className="text-xs text-muted-foreground pl-6">
                🎵 {moodToast.musicName} · {moodToast.musicStyle}
                {!musicEnabled && '（点击音乐按钮开启沉浸体验）'}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <TradeCard
        ctrl={ctrl}
        simStarted={props.simStarted}
        isRunning={props.isRunning}
        isTimeTraveling={props.isTimeTraveling}
        initialBalance={props.initialBalance}
        onInitialBalanceChange={props.onInitialBalanceChange}
        onPauseSimulation={props.onPauseSimulation}
      />

      {/* 市场新闻面板 */}
      <NewsPanel displayedNews={ctrl.displayedNews} simStarted={props.simStarted} />

      {/* 风险提示 */}
      <div className="rounded-lg border border-amber-400/30 bg-amber-500/5 px-4 py-3 flex items-start gap-3">
        <div className="size-8 shrink-0 rounded-lg bg-amber-500/15 text-amber-300 flex items-center justify-center">
          <AlertTriangle className="size-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-amber-100">风险提示</div>
          <p className="text-xs text-amber-200/70 mt-0.5 leading-relaxed">
            此模拟纯属娱乐，不真实不准确，不作为任何投资决策依据。
            外汇交易存在高风险，真实交易请务必谨慎决策、量力而行。
          </p>
        </div>
      </div>

      <ForexDialogs ctrl={ctrl} />
    </motion.section>
  );
}