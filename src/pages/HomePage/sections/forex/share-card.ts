import type { ISimulationReport } from '@/data/forex-trading';
import { SITE_NAME } from '@/config/site';
import { formatSignedPct, formatSignedUsd } from './format';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const FONT = '"Microsoft YaHei", "PingFang SC", system-ui, -apple-system, "Segoe UI", sans-serif';

function pnlColor(value: number): string {
  if (value > 0) return '#fb7185'; // 涨红
  if (value < 0) return '#34d399'; // 跌绿
  return '#cbd5e1';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 生成 1080×1350 战报分享卡；调用方负责下载/展示。 */
export function renderShareCard(report: ISimulationReport): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前环境不支持 Canvas');

  // 背景
  const bg = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  bg.addColorStop(0, '#070b14');
  bg.addColorStop(0.55, '#0f172a');
  bg.addColorStop(1, '#111827');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 顶部光晕
  const glow = ctx.createRadialGradient(860, 120, 20, 860, 120, 520);
  glow.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_WIDTH, 700);

  // 品牌 / 标题
  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(SITE_NAME, 72, 96);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 68px ${FONT}`;
  ctx.fillText('模拟战报', 72, 188);
  ctx.fillStyle = '#64748b';
  ctx.font = `400 28px ${FONT}`;
  ctx.fillText(report.timeline, 72, 236);

  // 收益率大数字
  const color = pnlColor(report.totalPnL);
  ctx.fillStyle = color;
  ctx.font = `800 132px ${FONT}`;
  ctx.fillText(formatSignedPct(report.totalReturn), 72, 430);
  ctx.fillStyle = '#94a3b8';
  ctx.font = `400 32px ${FONT}`;
  ctx.fillText(`盈亏 ${formatSignedUsd(report.totalPnL)}`, 76, 486);

  // 统计卡片
  const stats: Array<[string, string]> = [
    ['最大回撤', `${report.maxDrawdown.toFixed(1)}%`],
    ['胜率', `${report.winRate.toFixed(1)}%`],
    ['交易笔数', `${report.totalTrades}`],
    ['最终净值', `$${report.finalEquity.toLocaleString(undefined, { maximumFractionDigits: 2 })}`],
  ];
  stats.forEach(([label, value], index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 72 + col * 474;
    const y = 580 + row * 210;
    drawRoundedRect(ctx, x, y, 444, 180, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 26px ${FONT}`;
    ctx.fillText(label, x + 32, y + 56);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 48px ${FONT}`;
    ctx.fillText(value, x + 32, y + 124);
  });

  // 底部信息
  ctx.fillStyle = '#64748b';
  ctx.font = `400 24px ${FONT}`;
  ctx.fillText(`初始资金 $${report.initialBalance.toLocaleString()}`, 72, 1120);
  ctx.fillText(`模拟时间 ${report.simStartTime} → ${report.simEndTime}`, 72, 1162);
  ctx.fillStyle = '#475569';
  ctx.font = `400 22px ${FONT}`;
  ctx.fillText('纯娱乐模拟 · 不构成任何投资建议', 72, 1250);
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleDateString('zh-CN'), CARD_WIDTH - 72, 1250);
  ctx.textAlign = 'left';

  return canvas;
}

/** 下载战报分享卡 PNG。 */
export function downloadShareCard(report: ISimulationReport): void {
  try {
    const canvas = renderShareCard(report);
    const filename = `tradespar-${report.id.replace(/^report-/, '')}.png`;
    const triggerDownload = (href: string) => {
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      link.click();
    };
    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        triggerDownload(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        triggerDownload(canvas.toDataURL('image/png'));
      }
    }, 'image/png');
  } catch (error) {
    console.error('[ShareCard] 生成分享卡失败', error);
  }
}

/** 分享文案（可复制到剪贴板）。 */
export function shareCardText(report: ISimulationReport): string {
  return `我在「${SITE_NAME}」的 ${report.timeline} 用 $${report.initialBalance.toLocaleString()} 跑出 ${formatSignedPct(report.totalReturn)}，最大回撤 ${report.maxDrawdown.toFixed(1)}%，胜率 ${report.winRate.toFixed(1)}%（${report.totalTrades} 笔）。`;
}
