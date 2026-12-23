package com.myguard.app

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.text.DateFormat
import java.util.Date

/** Small UI helpers. No third-party libraries, so the APK stays small. */
object Ui {
    val BLUE = Color.parseColor("#0B5FFF")
    val TEXT = Color.parseColor("#F2F4F7")
    val MUTED = Color.parseColor("#9AA4B2")
    val BG = Color.parseColor("#0B0F14")
    val CARD = Color.parseColor("#121821")
    val LINE = Color.parseColor("#1F2937")
    val RED = Color.parseColor("#F87171")
    val RED_BG = Color.parseColor("#3B1F1F")
    val AMBER = Color.parseColor("#FBBF24")
    val AMBER_BG = Color.parseColor("#3B2F1F")
    val GREEN = Color.parseColor("#4ADE80")
    val GREEN_BG = Color.parseColor("#1F3B2F")

    fun dp(ctx: Context, v: Int): Int = (v * ctx.resources.displayMetrics.density).toInt()

    fun round(color: Int, radiusPx: Int, strokePx: Int = 0, strokeColor: Int = LINE): GradientDrawable {
        val bg = GradientDrawable()
        bg.cornerRadius = radiusPx.toFloat()
        bg.setColor(color)
        if (strokePx > 0) bg.setStroke(strokePx, strokeColor)
        return bg
    }

    fun text(ctx: Context, s: String, sizeSp: Float = 15f, color: Int = TEXT, bold: Boolean = false): TextView {
        val t = TextView(ctx)
        t.text = s
        t.textSize = sizeSp
        t.setTextColor(color)
        t.setLineSpacing(0f, 1.15f)
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD)
        return t
    }

    fun card(ctx: Context, topMargin: Int = 12): LinearLayout {
        val c = LinearLayout(ctx)
        c.orientation = LinearLayout.VERTICAL
        val pad = dp(ctx, 14)
        c.setPadding(pad, pad, pad, pad)
        c.background = round(CARD, dp(ctx, 14), dp(ctx, 1))
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.topMargin = dp(ctx, topMargin)
        c.layoutParams = lp
        return c
    }

    fun cardTitle(ctx: Context, c: LinearLayout, title: String) {
        c.addView(text(ctx, title, 16f, TEXT, bold = true))
    }

    fun body(ctx: Context, c: LinearLayout, s: String, sizeSp: Float = 14f, color: Int = MUTED): TextView {
        val t = text(ctx, s, sizeSp, color)
        t.setPadding(0, dp(ctx, 6), 0, 0)
        c.addView(t)
        return t
    }

    fun button(ctx: Context, label: String, primary: Boolean = false): Button {
        val b = Button(ctx)
        b.text = label
        b.isAllCaps = false
        b.textSize = 15f
        if (primary) {
            b.setBackgroundColor(BLUE)
            b.setTextColor(Color.WHITE)
        }
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.topMargin = dp(ctx, 8)
        b.layoutParams = lp
        return b
    }

    fun input(ctx: Context, hint: String, password: Boolean = false, uri: Boolean = false): EditText {
        val e = EditText(ctx)
        e.hint = hint
        e.textSize = 15f
        e.isSingleLine = true
        e.setTextColor(TEXT)
        e.setHintTextColor(MUTED)
        e.background = round(CARD, dp(ctx, 8), dp(ctx, 1))
        e.setPadding(dp(ctx, 10), dp(ctx, 8), dp(ctx, 10), dp(ctx, 8))
        e.inputType = when {
            password -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            uri -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            else -> InputType.TYPE_CLASS_TEXT
        }
        return e
    }

    /** Returns the scroll view and the column to add content to. */
    fun scroll(ctx: Context): Pair<ScrollView, LinearLayout> {
        val scroll = ScrollView(ctx)
        scroll.setBackgroundColor(BG)
        scroll.isFillViewport = true
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(dp(ctx, 16), dp(ctx, 16), dp(ctx, 16), dp(ctx, 28))
        scroll.addView(col)
        return Pair(scroll, col)
    }

    fun labelName(label: String): String = when (label) {
        "dangerous" -> "Dangerous"
        "check" -> "Check"
        else -> "No known problem"
    }

    fun labelFg(label: String): Int = when (label) {
        "dangerous" -> RED
        "check" -> AMBER
        else -> GREEN
    }

    fun labelBg(label: String): Int = when (label) {
        "dangerous" -> RED_BG
        "check" -> AMBER_BG
        else -> GREEN_BG
    }

    fun badge(ctx: Context, label: String): TextView {
        val t = text(ctx, labelName(label), 12f, labelFg(label), bold = true)
        val h = dp(ctx, 6)
        val v = dp(ctx, 2)
        t.setPadding(h, v, h, v)
        t.background = round(labelBg(label), dp(ctx, 10))
        return t
    }

    fun fmtTime(ts: Long): String =
        DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(ts))

    fun fmtAgo(ts: Long): String {
        val s = maxOf(0L, (System.currentTimeMillis() - ts) / 1000)
        return when {
            s < 60 -> "$s sec ago"
            s < 3600 -> "${s / 60} min ago"
            s < 86400 -> "${s / 3600} h ago"
            else -> "${s / 86400} days ago"
        }
    }

    fun until(ts: Long): String {
        val s = (ts - System.currentTimeMillis()) / 1000
        return when {
            s <= 0 -> "now"
            s < 60 -> "in $s sec"
            else -> "in ${s / 60} min"
        }
    }

    fun toast(ctx: Context, msg: String) {
        Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show()
    }

    fun sep(ctx: Context, padTop: Int = 10): View {
        val v = View(ctx)
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(ctx, 1))
        lp.topMargin = dp(ctx, padTop)
        lp.bottomMargin = dp(ctx, 4)
        v.layoutParams = lp
        v.setBackgroundColor(LINE)
        return v
    }
}
