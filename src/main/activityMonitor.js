import { powerMonitor } from 'electron'

const TICK_MS = 15 * 1000
const DEFAULT_THRESHOLD_MINUTES = 5

// 周期读取"是否有进行中的打卡 + 系统空闲时长"：空闲时提示用户扣除/结束，同时驱动托盘 tooltip 实时计时
export class ActivityMonitor {
  constructor(getActiveEntry, { onTooltipUpdate, onIdleDetected, getIdleConfig }) {
    this.getActiveEntry = getActiveEntry
    this.onTooltipUpdate = onTooltipUpdate
    this.onIdleDetected = onIdleDetected
    this.getIdleConfig = getIdleConfig
    this.timer = null
    this.idleNotified = false
  }

  start() {
    if (this.timer) return
    this._tick()
    this.timer = setInterval(() => this._tick(), TICK_MS)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  _tick() {
    const active = this.getActiveEntry()
    this.onTooltipUpdate(active ? Date.now() - active.startAt : null)

    // 配置实时读取：用户在设置页改动阈值/开关后，下一次 tick 立即生效，无需重启
    const idleConfig = this.getIdleConfig?.() || {}
    if (idleConfig.enabled === false) {
      this.idleNotified = false
      return
    }
    const thresholdSec = Math.max(1, idleConfig.thresholdMinutes || DEFAULT_THRESHOLD_MINUTES) * 60

    // 用户操作鼠标键盘后系统空闲时长会回到 0，据此复位提示标记：一次空闲周期只提示一次
    const idleSec = powerMonitor.getSystemIdleTime()
    if (active && idleSec >= thresholdSec) {
      if (!this.idleNotified) {
        this.idleNotified = true
        this.onIdleDetected({ idleStartAt: Date.now() - idleSec * 1000, idleSeconds: idleSec })
      }
    } else {
      this.idleNotified = false
    }
  }
}
