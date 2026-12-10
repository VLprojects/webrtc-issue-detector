import { expect } from 'chai';
import NetworkScoresCalculator from '../src/NetworkScoresCalculator';
import { WebRTCStatsParsed } from '../src/types';

const createStats = (
  { packetsReceived, packetsLost, rttSec }: { packetsReceived: number, packetsLost: number, rttSec: number },
): WebRTCStatsParsed => ({
  connection: {
    id: 'connection-1',
    packetsReceived,
    packetsSent: 0,
    currentRoundTripTime: rttSec,
  },
  audio: { inbound: [{ ssrc: 1, jitter: 0.01, packetsLost }], outbound: [] },
  video: { inbound: [], outbound: [] },
  remote: { audio: { inbound: [] }, video: { inbound: [] } },
} as unknown as WebRTCStatsParsed);

const calculateInboundMOS = ({ lossPct, rttSec }: { lossPct: number, rttSec: number }): number => {
  const calculator = new NetworkScoresCalculator();
  calculator.calculate(createStats({ packetsReceived: 1000, packetsLost: 0, rttSec }));

  const packetsLost = Math.round((1000 * lossPct) / (100 - lossPct));
  const { inbound } = calculator.calculate(createStats({ packetsReceived: 2000, packetsLost, rttSec }));

  return inbound as number;
};

const expectNonIncreasing = (scores: number[]): void => {
  scores.slice(1).forEach((score, index) => {
    expect(score, `score #${index + 1} must not exceed the previous one`).to.be.at.most(scores[index]);
  });
};

describe('NetworkScoresCalculator', () => {
  describe('calculate MOS', () => {
    it('should not increase MOS as packet loss grows', () => {
      const scores = [0, 10, 20, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 95]
        .map((lossPct) => calculateInboundMOS({ lossPct, rttSec: 0.05 }));

      expectNonIncreasing(scores);
    });

    it('should not increase MOS as RTT grows', () => {
      const scores = [0.05, 0.3, 0.5, 0.8, 1, 1.2, 1.5, 2, 3, 10]
        .map((rttSec) => calculateInboundMOS({ lossPct: 0, rttSec }));

      expectNonIncreasing(scores);
    });

    it('should return minimal MOS when R-factor drops below zero', () => {
      expect(calculateInboundMOS({ lossPct: 70, rttSec: 0.05 })).to.equal(1);
      expect(calculateInboundMOS({ lossPct: 0, rttSec: 3 })).to.equal(1);
    });

    it('should keep MOS within [1, 4.5]', () => {
      [
        { lossPct: 0, rttSec: 0 },
        { lossPct: 0, rttSec: 0.05 },
        { lossPct: 35, rttSec: 0.05 },
        { lossPct: 99, rttSec: 5 },
      ].forEach((params) => {
        expect(calculateInboundMOS(params)).to.be.within(1, 4.5);
      });
    });

    it('should ignore negative packet loss delta', () => {
      const calculator = new NetworkScoresCalculator();
      calculator.calculate(createStats({ packetsReceived: 1000, packetsLost: 100, rttSec: 0.05 }));
      const { inbound } = calculator.calculate(createStats({ packetsReceived: 2000, packetsLost: 50, rttSec: 0.05 }));

      expect(inbound).to.equal(calculateInboundMOS({ lossPct: 0, rttSec: 0.05 }));
    });
  });
});
