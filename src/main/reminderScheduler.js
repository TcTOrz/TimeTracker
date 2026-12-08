import dayjs from 'dayjs'
import { createReminderWindow, isReminderWindowOpen, closeReminderWindow } from './windows.js'

const HEARTBEAT_MS = 60 * 1000
const AUTO_DISMISS_MS = 2 * 60 * 1000

// 维护"下一次提醒时间"状态机：每分钟心跳检查一次，命中免打扰则跳过并直接重算下一次，不堆积补发
export class ReminderScheduler {
  constructor(getReminderSettings) {
    this.getReminderSettings = getReminderSettings
    this.nextFireAt = null
    this.heartbeatTimer = null
    this.autoDismissTimer = null
  }

  start() {
    this.recalculate()
    this.heartbeatTimer = setInterval(() => this._tick(), HEARTBEAT_MS)
  }

  stop() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer)
    this.heartbeatTimer = null
    this.clearAutoDismiss()
  }

  recalculate() {
    const reminder = this.getReminderSettings()
    if (!reminder || !reminder.enabled) {
      this.nextFireAt = null
      return
    }
    const now = dayjs()
    if (reminder.mode === 'fixedTimes') {
      this.nextFireAt = this._nextFixedTime(now, reminder.fixedTimes)
    } else {
      const minutes = Math.max(5, Number(reminder.intervalMinutes) || 60)
      this.nextFireAt = now.add(minutes, 'minute')
    }
  }

  snooze(minutes) {
    this.nextFireAt = dayjs().add(minutes, 'minute')
  }

  clearAutoDismiss() {
    if (this.autoDismissTimer) {
      clearTimeout(this.autoDismissTimer)
      this.autoDismissTimer = null
    }
  }

  _nextFixedTime(now, fixedTimes) {
    if (!fixedTimes || fixedTimes.length === 0) {
      return now.add(60, 'minute')
    }
    const todayCandidates = fixedTimes
      .map((t) => this._combineTime(now, t))
      .filter((d) => d.isAfter(now))
      .sort((a, b) => a.valueOf() - b.valueOf())
    if (todayCandidates.length > 0) return todayCandidates[0]

    const tomorrow = now.add(1, 'day')
    const sorted = [...fixedTimes].sort()
    return this._combineTime(tomorrow, sorted[0])
  }

  _combineTime(baseDay, hhmm) {
    const [h, m] = hhmm.split(':').map(Number)
    return baseDay.hour(h).minute(m).second(0).millisecond(0)
  }

  _toMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number)
    return h * 60 + m
  }

  _isInQuietHours(now, quietHours) {
    if (!quietHours || quietHours.length === 0) return false
    const nowMinutes = now.hour() * 60 + now.minute()
    return quietHours.some(({ start, end }) => {
      const s = this._toMinutes(start)
      const e = this._toMinutes(end)
      if (s <= e) return nowMinutes >= s && nowMinutes <= e
      return nowMinutes >= s || nowMinutes <= e // 跨午夜区间，如 22:00-06:00
    })
  }

  _tick() {
    const reminder = this.getReminderSettings()
    if (!reminder || !reminder.enabled) {
      this.nextFireAt = null
      return
    }
    if (!this.nextFireAt) {
      this.recalculate()
      return
    }
    const now = dayjs()
    if (now.isBefore(this.nextFireAt)) return

    if (this._isInQuietHours(now, reminder.quietHours)) {
      this.recalculate()
      return
    }

    if (!isReminderWindowOpen()) {
      createReminderWindow()
      this.clearAutoDismiss()
      this.autoDismissTimer = setTimeout(() => {
        closeReminderWindow()
      }, AUTO_DISMISS_MS)
    }
    this.recalculate()
  }
}
