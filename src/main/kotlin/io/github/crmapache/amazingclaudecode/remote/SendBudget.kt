package io.github.crmapache.amazingclaudecode.remote

import kotlin.math.ceil
import kotlin.math.min

/**
 * How many frames the line to the relay may send right now.
 *
 * The relay counts what each connection sends in a minute and hangs up past its limit (6000 by
 * default, see relay/src/config.ts) - and this IDE's connection carries every device and every project
 * at once. A phone switching between a few busy conversations, each switch answered with a catch-up of
 * hundreds of frames on top of the live stream, was enough to cross it. So the line paces itself rather
 * than finding out from the relay.
 *
 * A token bucket: [PER_SECOND] tokens a second, never more than [BURST] saved up. In any minute that
 * comes to at most `BURST + 60 * PER_SECOND` frames - 4880, comfortably under the relay's default -
 * whichever way the minute falls against the relay's own window. What does not fit waits in the queue
 * (see RemoteOutbox), which collapses into "ask again" if it waits too long, exactly as it does when
 * the network is down.
 */
internal class SendBudget(
    private val perSecond: Int = PER_SECOND,
    private val burst: Int = BURST,
    /** Nanoseconds, monotonic: the wall clock can jump, and a budget that jumps with it is no budget. */
    private val clock: () -> Long = System::nanoTime,
) {

    private var tokens = burst.toDouble()

    private var refilledAt = clock()

    /**
     * Up to [wanted] frames that may go out now, and they are counted as gone from this moment.
     *
     * Taken in one step rather than "how many may I" and later "I sent this many": the clock moves in
     * between, and a thread held up between the two would be credited again for the same second - two
     * bursts back to back. A frame taken and then not sent is simply not given back; the budget errs on
     * the side of sending less.
     */
    @Synchronized
    fun take(wanted: Int): Int {
        refill()
        val granted = min(wanted, tokens.toInt())
        tokens -= granted
        return granted
    }

    /** How long until at least one more frame may go - 0 if one may go now. */
    @Synchronized
    fun millisUntilNext(): Long {
        refill()
        if (tokens >= 1) {
            return 0
        }
        return ceil((1 - tokens) * 1000 / perSecond).toLong()
    }

    private fun refill() {
        val now = clock()
        // In doubles before multiplying: in longs, the product overflows after a few years between two calls.
        val elapsed = (now - refilledAt).toDouble()
        tokens = min(burst.toDouble(), tokens + elapsed * perSecond / NANOS_PER_SECOND)
        refilledAt = now
    }

    companion object {
        const val PER_SECOND = 80

        const val BURST = 80

        private const val NANOS_PER_SECOND = 1_000_000_000.0
    }
}
