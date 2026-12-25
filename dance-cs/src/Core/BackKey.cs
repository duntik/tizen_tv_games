// Back key: a short press opens the menu (or closes what is open), holding it for a second exits.
// Remotes differ: some send repeated Down events while held (after an auto-repeat delay), some never
// send Up. The rules here never turn a lost Up into an exit — only a stream of repeated Downs lasting
// LongMs counts as a hold. A press settled as short by the timeout can still become a hold if repeats
// keep coming (the menu is then already open; the app exits anyway).
namespace TvDance
{
    public sealed class BackKey
    {
        public enum Act { None, Short, Long }

        public long LongMs = 1000;      // hold this long (with repeats) = exit
        public long NoUpMs = 700;       // no Up and no repeat by then = it was a short press
        public long RepeatGapMs = 350;  // repeats closer than this belong to one hold

        bool pressing, handled, repeat, soft;
        long downAt, lastDown;

        public bool Pressing => pressing;

        public Act Down(long now)
        {
            if (pressing && now - lastDown > RepeatGapMs * 3)
            {
                // the Up of the previous press was lost: settle it, then this is a new press
                bool wasHandled = handled;
                Start(now);
                return wasHandled ? Act.None : Act.Short;
            }
            if (!pressing) { Start(now); return Act.None; }
            lastDown = now;
            repeat = true;
            if ((!handled || soft) && now - downAt >= LongMs) { handled = true; soft = false; return Act.Long; }
            return Act.None;
        }

        public Act Up(long now)
        {
            if (!pressing) return Act.None;
            pressing = false;
            if (handled) return Act.None;
            handled = true;
            return repeat && now - downAt >= LongMs ? Act.Long : Act.Short;
        }

        /// <summary>Call often (every 100 ms). Settles presses whose Up never comes.</summary>
        public Act Tick(long now)
        {
            if (!pressing || handled) return Act.None;
            if (!repeat && now - downAt >= NoUpMs) { handled = true; soft = true; return Act.Short; }
            if (repeat && now - lastDown > RepeatGapMs)
            {
                // repeats stopped without an Up
                handled = true;
                return lastDown - downAt >= LongMs ? Act.Long : Act.Short;
            }
            return Act.None;
        }

        void Start(long now)
        {
            pressing = true; handled = false; repeat = false; soft = false; downAt = now; lastDown = now;
        }
    }
}
