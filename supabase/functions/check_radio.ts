import {
  fetchChannel,
  forzaChannel,
  nocerinaChannel,
} from "./_shared/forza.ts";
await Promise.all(
  ([nocerinaChannel, forzaChannel] as const).map(async (channel) => {
    const broadcast = await fetchChannel(channel, fetch);
    console.log(
      channel === forzaChannel ? "ForzaNocerina" : "Nocerina Live",
      broadcast?.title ?? "offline",
    );
  }),
);
