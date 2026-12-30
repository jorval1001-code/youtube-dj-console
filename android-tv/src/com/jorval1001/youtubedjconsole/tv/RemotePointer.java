package com.jorval1001.youtubedjconsole.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.os.SystemClock;
import android.view.Choreographer;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;

/** Arrows move the pointer (and scroll at the edges), OK taps, channel up/down scrolls. */
class RemotePointer extends View implements Choreographer.FrameCallback {
    private static final long HIDE_AFTER_MS = 5000;

    private final View target;
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float dp;
    private final Runnable hide = () -> setVisibility(INVISIBLE);

    private float x = -1, y = -1;
    private int dx, dy;
    private boolean moving;
    private long moveStart, lastFrame, tapStart;

    RemotePointer(Context context, View target) {
        super(context);
        this.target = target;
        dp = getResources().getDisplayMetrics().density;
        fill.setColor(0xE6FFFFFF);
        ring.setColor(0xFF06B6D4);
        ring.setStyle(Paint.Style.STROKE);
        ring.setStrokeWidth(3 * dp);
        setFocusable(false);
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        if (x < 0) {
            x = w / 2f;
            y = h / 2f;
        }
        x = Math.min(x, w - 1);
        y = Math.min(y, h - 1);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        canvas.drawCircle(x, y, 7 * dp, fill);
        canvas.drawCircle(x, y, 9 * dp, ring);
    }

    boolean handleKey(KeyEvent event) {
        boolean down = event.getAction() == KeyEvent.ACTION_DOWN;
        switch (event.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_LEFT:
                return steer(down, -1, 0);
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                return steer(down, 1, 0);
            case KeyEvent.KEYCODE_DPAD_UP:
                return steer(down, 0, -1);
            case KeyEvent.KEYCODE_DPAD_DOWN:
                return steer(down, 0, 1);
            case KeyEvent.KEYCODE_DPAD_CENTER:
                show();
                if (down && event.getRepeatCount() == 0) {
                    tapStart = SystemClock.uptimeMillis();
                    touch(MotionEvent.ACTION_DOWN);
                } else if (!down) {
                    touch(MotionEvent.ACTION_UP);
                }
                return true;
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_PAGE_UP:
                if (down) scroll(3);
                return true;
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_PAGE_DOWN:
                if (down) scroll(-3);
                return true;
            default:
                return false;
        }
    }

    void stop() {
        moving = false;
        dx = dy = 0;
    }

    private boolean steer(boolean down, int stepX, int stepY) {
        show();
        if (!down) {
            if (stepX != 0) dx = 0;
            if (stepY != 0) dy = 0;
            return true;
        }
        if (stepX != 0) dx = stepX;
        if (stepY != 0) dy = stepY;
        if (!moving) {
            moving = true;
            moveStart = SystemClock.uptimeMillis();
            lastFrame = 0;
            move(12 * dp); // a short press is a precise step
            Choreographer.getInstance().postFrameCallback(this);
        }
        return true;
    }

    @Override
    public void doFrame(long nanos) {
        if (dx == 0 && dy == 0) moving = false;
        if (!moving) return;
        float seconds = lastFrame == 0 ? 0 : Math.min((nanos - lastFrame) / 1e9f, 0.05f);
        lastFrame = nanos;
        long held = SystemClock.uptimeMillis() - moveStart;
        if (held > 200) {
            // Speeds up from 150 to 650 dp/s over the first second and a half
            move((150 + 500 * Math.min(1f, (held - 200) / 1500f)) * dp * seconds);
        }
        Choreographer.getInstance().postFrameCallback(this);
    }

    private void move(float distance) {
        float nextY = y + dy * distance;
        // Past the top or bottom edge, scroll the page instead
        if (nextY < 0 || nextY > getHeight() - 1) scroll(-dy * Math.max(0.15f, distance / (64 * dp)));
        x = Math.max(0, Math.min(getWidth() - 1, x + dx * distance));
        y = Math.max(0, Math.min(getHeight() - 1, nextY));
        invalidate();
    }

    private void show() {
        setVisibility(VISIBLE);
        removeCallbacks(hide);
        postDelayed(hide, HIDE_AFTER_MS);
    }

    private void touch(int action) {
        MotionEvent event = MotionEvent.obtain(tapStart, SystemClock.uptimeMillis(), action, x, y, 0);
        event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        target.dispatchTouchEvent(event);
        event.recycle();
    }

    private void scroll(float amount) {
        long now = SystemClock.uptimeMillis();
        MotionEvent.PointerProperties id = new MotionEvent.PointerProperties();
        id.toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords at = new MotionEvent.PointerCoords();
        at.x = x;
        at.y = y;
        at.setAxisValue(MotionEvent.AXIS_VSCROLL, amount);
        MotionEvent event = MotionEvent.obtain(now, now, MotionEvent.ACTION_SCROLL, 1,
                new MotionEvent.PointerProperties[]{id}, new MotionEvent.PointerCoords[]{at},
                0, 0, 1, 1, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        target.dispatchGenericMotionEvent(event);
        event.recycle();
    }
}
