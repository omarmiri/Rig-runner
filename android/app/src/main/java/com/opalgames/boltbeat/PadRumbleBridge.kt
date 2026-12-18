package com.opalgames.boltbeat

import android.os.Build
import android.os.CombinedVibration
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.InputDevice
import android.webkit.JavascriptInterface

/**
 * window.BoltBeatPad in the page: rumble for the controller. The page's Gamepad API pad is a shim
 * (see MainActivity), so its vibrationActuator.playEffect() calls this. Only a controller's own
 * motors are used, never the phone's: the phone may be on a stand across the room.
 */
class PadRumbleBridge {

    @JavascriptInterface
    fun rumble(ms: Int, strength: Double) {
        val duration = ms.coerceIn(1, 2000).toLong()
        val amp = (strength.coerceIn(0.0, 1.0) * 255).toInt().coerceIn(1, 255)
        for (id in InputDevice.getDeviceIds()) {
            val dev = InputDevice.getDevice(id) ?: continue
            val s = dev.sources
            if ((s and InputDevice.SOURCE_GAMEPAD) != InputDevice.SOURCE_GAMEPAD &&
                (s and InputDevice.SOURCE_JOYSTICK) != InputDevice.SOURCE_JOYSTICK) continue
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = dev.vibratorManager
                    if (vm.vibratorIds.isNotEmpty()) {
                        vm.vibrate(CombinedVibration.createParallel(VibrationEffect.createOneShot(duration, amp)))
                        continue
                    }
                }
                @Suppress("DEPRECATION")
                val v: Vibrator = dev.vibrator
                if (!v.hasVibrator()) continue
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) v.vibrate(VibrationEffect.createOneShot(duration, amp))
                else @Suppress("DEPRECATION") v.vibrate(duration)
            } catch (_: Exception) {
                // a pad that drops out mid-call, or a driver without rumble: nothing to do
            }
        }
    }
}
