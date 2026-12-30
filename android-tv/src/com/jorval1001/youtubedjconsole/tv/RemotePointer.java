package com.jorval1001.youtubedjconsole.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.os.SystemClock;
import android.view.Choreographer;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;

/** Arrows move the pointer (and scroll at the edges), OK taps or, held, drags; channel up/down scrolls. */
class RemotePointer extends View implements Choreographer.FrameCallback {
    private static final long HIDE_AFTER_MS = 5000;

    private final View target;
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint outline = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path arrow = new Path();
    private final float dp;
    private final Runnable hide = () -> setVisibility(INVISIBLE);

    private float x = -1, y = -1;
    private int dx, dy;
    private boolean moving, pressed;
    private long moveStart, lastFrame, tapStart;

    RemotePointer(Context context, View target) {
        super(context);
        this.target = target;
        dp = getResources().getDisplayMetrics().density;
        fill.setColor(0xFFFFFFFF);
        outline.setColor(0xFF000000);
        outline.setStyle(Paint.Style.STROKE);
        outline.setStrokeJoin(Paint.Join.ROUND);
        outline.setStrokeWidth(2 * dp);
        // Small arrow whose tip is the exact point, so it doesn't cover what it points at
        float[][] points = {{0, 0}, {0, 13}, {3.2f, 10}, {5.4f, 15}, {7.6f, 14}, {5.4f, 9.2f}, {9.5f, 9.2f}};
        for (float[] p : points) {
            if (arrow.isEmpty()) arrow.moveTo(p[0] * dp, p[1] * dp);
            else arrow.lineTo(p[0] * dp, p[1] * dp);
        }
        arrow.close();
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
        canvas.translate(x, y);
        canvas.drawPath(arrow, outline);
        canvas.drawPath(arrow, fill);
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
                    // An arrow still held would turn this click into a drag
                    moving = false;
                    dx = dy = 0;
                    tapStart = SystemClock.uptimeMillis();
                    pressed = true;
                    touch(MotionEvent.ACTION_DOWN);
                } else if (!down && pressed) {
                    pressed = false;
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
        if (pressed) {
            pressed = false;
            touch(MotionEvent.ACTION_CANCEL);
        }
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
            move(6 * dp); // a short press is a precise step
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
        if (!pressed && (nextY < 0 || nextY > getHeight() - 1)) scroll(-dy * Math.max(0.15f, distance / (64 * dp)));
        x = Math.max(0, Math.min(getWidth() - 1, x + dx * distance));
        y = Math.max(0, Math.min(getHeight() - 1, nextY));
        if (pressed) touch(MotionEvent.ACTION_MOVE);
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
