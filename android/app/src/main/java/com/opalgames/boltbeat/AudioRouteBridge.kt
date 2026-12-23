package com.opalgames.boltbeat

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import org.json.JSONObject

/**
 * window.BoltBeatAudio in the page. Dance-off timing (web/js/timing.js) keeps a separate audio
 * delay per output, because Bluetooth lags far more than the phone's speaker (and a car more than
 * earbuds) and the WebView doesn't report that reliably.
 *
 * [output] says what is playing now; [onChange] fires (on the main thread) when an output is
 * connected or disconnected, so the page can look again. It may fire with nothing changed.
 */
class AudioRouteBridge(context: Context, private val onChange: () -> Unit) {
    private val audio = context.getSystemService(AudioManager::class.java)
    private val handler = Handler(Looper.getMainLooper())
    private val notify = Runnable { onChange() }

    private val callback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>?) = devicesChanged()
        override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>?) = devicesChanged()
    }

    fun start() { audio?.registerAudioDeviceCallback(callback, handler) }

    fun stop() {
        audio?.unregisterAudioDeviceCallback(callback)
        handler.removeCallbacks(notify)
    }

    // The sound follows the device list by a moment (Bluetooth can take a second or two): look twice.
    private fun devicesChanged() {
        handler.removeCallbacks(notify)
        handler.postDelayed(notify, 500)
        handler.postDelayed(notify, 2500)
    }

    /** {"type": "bluetooth", "name": "My Car"}. The name is only for telling two devices of one type
     *  apart (and showing the player which); it is empty when Android doesn't give one. */
    @JavascriptInterface
    fun output(): String {
        val device = try { current() } catch (_: RuntimeException) { null }
        val name = device?.productName?.toString()?.trim().orEmpty()
        return JSONObject()
            .put("type", typeName(device?.type))
            .put("name", if (name == Build.MODEL) "" else name) // Android's stand-in for "no name"
            .toString()
    }

    private fun current(): AudioDeviceInfo? {
        val am = audio ?: return null
        // Android 13+ says exactly where game sound goes, Android Auto included.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val media = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
            am.getAudioDevicesForAttributes(media).firstOrNull()?.let { return it }
        }
        // Before that: the connected output that media normally prefers.
        val devices = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        return PREFERRED.firstNotNullOfOrNull { type -> devices.firstOrNull { typeName(it.type) == type } }
    }

    private fun typeName(type: Int?): String = when (type) {
        AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLE_SPEAKER,
        AudioDeviceInfo.TYPE_BLE_BROADCAST, AudioDeviceInfo.TYPE_HEARING_AID -> "bluetooth"
        AudioDeviceInfo.TYPE_REMOTE_SUBMIX, AudioDeviceInfo.TYPE_BUS, AudioDeviceInfo.TYPE_IP -> "cast" // Android Auto, casting
        AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_ACCESSORY -> "usb"
        AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> "wired"
        AudioDeviceInfo.TYPE_AUX_LINE, AudioDeviceInfo.TYPE_LINE_ANALOG, AudioDeviceInfo.TYPE_LINE_DIGITAL,
        AudioDeviceInfo.TYPE_DOCK -> "line"
        AudioDeviceInfo.TYPE_HDMI, AudioDeviceInfo.TYPE_HDMI_ARC, AudioDeviceInfo.TYPE_HDMI_EARC -> "hdmi"
        else -> "speaker"
    }

    private companion object {
        val PREFERRED = listOf("bluetooth", "cast", "usb", "wired", "line", "hdmi")
    }
}
