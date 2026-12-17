#!/usr/bin/env node
import {
  loadConfigFromEnv,
  resolveChannelIdForStreamer,
  validateRuntimeConfig,
} from './bot/config.js';
import { BotController } from './bot/runner.js';

const rawArgs = process.argv.slice(2);
const args = new Set(rawArgs);
const isTestMode = args.has('--test') || args.has('-t');
const isDryRun = args.has('--dry-run');
const streamerArg = rawArgs.find((a) => a.startsWith('--streamer='))?.split('=')[1]?.trim();

function printBanner() {
  console.log('================================================================');
  console.log('  TikTok Live Team Level-Up -> Discord Bot');
  console.log('================================================================');
}

function printValidationErrors(errors) {
  console.error('\nConfiguration check failed:\n');
  for (const err of errors) {
    console.error(`  • ${err}`);
  }
  console.error('\nCopy .env.example to .env and fill in the required values, then re-run.');
}

async function main() {
  printBanner();
  const config = loadConfigFromEnv();
  const controller = new BotController(config, { logToConsole: true });

  if (isTestMode) {
    const testStreamer = streamerArg || config.tiktokUsernames?.[0] || config.tiktokUsername;
    console.log(
      isDryRun
        ? `Running in --test --dry-run mode for @${testStreamer} (formatting preview without sending to Discord)...\n`
        : `Running in --test mode for @${testStreamer} (dispatching a mock Team Level-Up alert to Discord)...\n`
    );

    if (!isDryRun) {
      const check = validateRuntimeConfig(config, {
        requireTikTok: false,
        requireDiscord: true,
        targetStreamer: testStreamer,
      });
      if (!check.valid) {
        printValidationErrors(check.errors);
        console.log('\nTip: Run "node index.js --test --dry-run" to preview your formatted message offline.');
        process.exit(1);
      }
    }

    try {
      const result = await controller.dispatchTestAlert(
        {
          nickname: 'Fancy Frog',
          username: 'fancyfrog99',
          streamer: testStreamer,
          level: 5,
          oldLevel: 4,
        },
        { dryRun: isDryRun }
      );

      console.log('\n--- Rendered Discord Message ---');
      console.log(`Target Channel: ${result.targetChannelId || '(unset)'}`);
      if (result.payload.content) {
        console.log(`Content (Ping): ${result.payload.content}`);
      } else {
        console.log('Content (Ping): (none — embed only)');
      }
      console.log(`Embed Author:   ${result.payload.embed.author?.name || '(none)'}`);
      console.log(`Embed Title:    ${result.payload.embed.title || '(none)'}`);
      console.log(`Embed Color:    ${result.payload.embed.colorHex}`);
      console.log(`Embed Body:\n${result.payload.embed.description}`);
      if (result.payload.embed.fields.length > 0) {
        console.log('Embed Fields:');
        for (const f of result.payload.embed.fields) {
          console.log(`  - ${f.name}: ${f.value}`);
        }
      }
      console.log(`Embed Footer:   ${result.payload.embed.footerText || '(none)'}`);
      console.log('--------------------------------\n');

      if (result.dispatchedToDiscord) {
        console.log(
          `Test alert delivered successfully to #${result.channelName} (Message ID: ${result.messageId}).`
        );
      } else {
        console.log('Dry-run complete. No message was sent to Discord.');
      }
      process.exit(0);
    } catch (err) {
      console.error(`\nFailed to send test alert: ${err.message}`);
      process.exit(1);
    }
  }

  // Live monitoring mode
  const check = validateRuntimeConfig(config, { requireTikTok: true, requireDiscord: true });
  if (!check.valid) {
    printValidationErrors(check.errors);
    process.exit(1);
  }

  const targets = config.tiktokUsernames || [config.tiktokUsername];
  console.log(`Monitored TikTok Creators (${targets.length}):`);
  for (const creator of targets) {
    const channelId = resolveChannelIdForStreamer(config, creator);
    const isCustom = Boolean(config.creatorChannels?.[creator.toLowerCase()]);
    console.log(
      `  • @${creator} -> Discord Channel ${channelId}${isCustom ? ' (dedicated)' : ' (default)'}`
    );
  }
  console.log(`Name Display Mode:     ${config.nameDisplayMode}`);
  console.log(`Min Notify Level:      ${config.minNotifyLevel}`);
  console.log(`Deduplication TTL:     ${config.dedupTtlSeconds}s`);
  console.log(`Debug Events Logging:  ${config.debugEvents ? 'ENABLED' : 'disabled'}`);
  console.log('');

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\nReceived ${signal}. Closing TikTok & Discord connections...`);
    try {
      await controller.stop();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  try {
    await controller.start();
    console.log('\nBot is active and monitoring for Team Level-Up events. Press Ctrl+C to stop.');
  } catch (err) {
    console.error(`\nStartup failed: ${err.message}`);
    process.exit(1);
  }
}

main();
