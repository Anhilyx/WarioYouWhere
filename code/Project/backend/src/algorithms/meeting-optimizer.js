/**
 * Selects the meeting place that minimizes the latest participant arrival.
 * Travel estimation stays injectable so routing remains separate from the
 * optimization algorithm.
 *
 * @param {Array<object>} participants Connected participants with availability.
 * @param {Array<object>} candidates Places that can host a meeting.
 * @param {(participant: object, place: object) => Promise<object|null>} estimate
 * @param {number} now Current time in epoch milliseconds.
 * @returns {Promise<object>} The optimal place and each participant's route.
 */
export async function optimizeMeeting(participants, candidates, estimate, now = Date.now()) {
  if (!participants.length) {
    throw Object.assign(new Error('No participants are connected.'), { status: 422 });
  }
  if (!candidates.length) {
    throw Object.assign(new Error('No places are enabled for meetings.'), { status: 422 });
  }

  let best = null;
  const rejected = [];

  for (const place of candidates) {
    const arrivals = [];

    for (const participant of participants) {
      const plan = await estimate(participant, place);
      if (!plan || !Number.isFinite(plan.duration_seconds)) {
        arrivals.length = 0;
        rejected.push({
          point_id: place.id,
          user_id: participant.id,
          reason: 'Destination is unreachable for this participant.',
        });
        break;
      }

      const departure_at = Math.max(now, participant.available_at || now);
      arrivals.push({
        user_id: participant.id,
        nickname: participant.nickname,
        departure_at,
        arrival_at: departure_at + plan.duration_seconds * 1000,
        travel_seconds: plan.duration_seconds,
        plan,
      });
    }

    if (arrivals.length !== participants.length) continue;

    const meeting_at = Math.max(...arrivals.map(arrival => arrival.arrival_at));
    const total_travel_seconds = arrivals.reduce(
      (total, arrival) => total + arrival.travel_seconds,
      0,
    );
    const isBetter = !best ||
      meeting_at < best.meeting_at ||
      (meeting_at === best.meeting_at && total_travel_seconds < best.total_travel_seconds);

    if (isBetter) {
      best = {
        place,
        meeting_at,
        wait_seconds: (meeting_at - now) / 1000,
        total_travel_seconds,
        participants: arrivals,
        calculated_at: now,
      };
    }
  }

  if (!best) {
    throw Object.assign(
      new Error('No place is reachable by everyone. Check network coverage, road connections, and indoor access.'),
      { status: 422, details: rejected },
    );
  }

  return { ...best, rejected };
}
