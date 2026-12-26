---
title: Night mail
language: en
theme: midnight
scheme: dark
motion: expressive
---

::::composition{id="mail" title="The next sailing" kind="pipeline"}
:::object{id="origin" title="Harbour"}
{{include: passages.md#waiting}}
:::
:::object{id="destination" title="Hilltop"}
No mail yet.
:::
::cue{at="b2@arrive" action="replace" target="origin" value="Dispatched"}
::cue{at="b2@arrive" action="replace" target="destination" value="Letter delivered"}
::::
