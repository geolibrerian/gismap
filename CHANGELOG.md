# Changelog

All notable changes to GIS Map Online are documented here. This project follows
[Semantic Versioning](https://semver.org/), and this file follows the
[Keep a Changelog](https://keepachangelog.com/) format.

## Unreleased

- **News in the header of the Discover pages.** Inside Discover, the top links now have **News** in place of **Discover**, which only led to the section you were already in. Other pages still link to Discover.
- **A News page in Discover, with RSS.** [News](https://gismap.online/discover/news/) lists every story and release from “What’s new” in the app, newest first, and has an RSS file you can follow in a feed reader. The Discover home page shows the three newest, and “Just released” in the side panel has an **All news** link. It is in Spanish, Portuguese and French too, each with its own RSS file; those are machine drafts, and no native speaker has reviewed them yet.
- **The About page answers more questions.** It now says what GISMap Online does, what data it opens, what it costs, where maps are kept and who makes it, with answers to common questions, for people and for AI assistants. It says the same in Spanish, Portuguese and French; those are machine drafts, and no native speaker has reviewed them yet. `/about` now leads there too.
- Fixed: the site’s AI search could give out broken links, because it reads each page’s links as if the page were at the top of the site. Links on the public pages now work either way.
- Fixed: a briefing link with no data layers, such as a chatbot's tour of landmarks, opened with a warning that some of the map could not be shown, although every slide had loaded. A map with briefing slides can now leave `layers` out of its JSON, and the instructions for AI assistants show how.
- Fixed: reloading a briefing opened from a readable `#map=json:` link, or sharing it from the address bar, opened an empty map. Starting the slides no longer re-encodes the address, and links already shared that way now open.
- **The AI assistants can make PDF reports.** Ask the Map assistant or the Analysis assistant for a PDF report, and it writes its findings and downloads the file. Before, they said they could not make a PDF.
  - A **map report** is about a layer, the whole map or many places, such as a ranking of countries. It has real tables, each layer's filter and number of features, and a page with the map as shown. No place has to be clicked.
  - The **Location Intelligence Report** is about one place: the one you last clicked, or one you name.
- Fixed: in reports written by AI, field names lost their underscores (`density_km2` became `densitykm2`) and tables printed as rows of `|`. Each table row is now a line with its numbers labelled.
- **A language switch on the Discover pages.** Every page under [Discover](https://gismap.online/discover/) now has a switch in its header: English, Español, Português (Brasil) or Français. It opens the same page in that language, at `/es/descubrir/`, `/pt-br/descobrir/` and `/fr/decouvrir/`, and that page’s links open the map in the same language. The translated guides’ headers now lead to these pages too. They are machine drafts; no native speaker has reviewed them yet.
- **Discover opens in your language.** Add `?lang=es`, `?lang=pt-BR` or `?lang=fr` to any Discover page’s address to open it in that language. The app’s own links to Discover do this, so they open in the language you use the map in.
- Fixed: the [AI page](https://gismap.online/discover/ai/) said the interface was only in English and Spanish. It now lists Brazilian Portuguese and French, and links the guides in all three languages.
- **French.** Choose **Français** under **Modes → Layout & display… → Language**, or add `?lang=fr` to a link. It covers everything Spanish and Portuguese do, with the same 12 guides at `/fr/`. The translation is a machine draft; no native speaker has reviewed it yet.
- **The AI connection window follows the language.** **Tools → Connect to AI**, its help, and the results of **Test connection** are now in Spanish, Portuguese and French.
- **More windows follow the language.** In Spanish, Portuguese and French: the Map, Analysis and Charts assistants; **Add data from a link** and the other windows for adding services; the starter catalog and ArcGIS folder lists; creating, saving, downloading and deleting projects; **Share & export**, the share window and **Export data**; the layer filter; **Labels**; and **Interface Skin**. An open assistant changes with the language and keeps what you were typing.
- **The big tool windows follow the language.** In Spanish, Portuguese and French:
  - **Style**, with its effects, 3D views, marker symbols and suggestions, and the editors for text boxes and drawing styles.
  - **Spatial Analysis**, with every analysis, its options, its results and its error messages, and **Create temporary layer**.
  - **Chart tools**: the Chart Builder, its suggestions, the chart panel and its settings, and **Start with data**.
  - The **Print Editor** and **Map PDF**, with the wording printed on the page. Names and titles you typed stay as they are.
  - Still in English: Dashboard Studio, Infographics, Query Data, the server connections, Cinematic and tour settings, and the map legend.
- **Data services follow the language.** In **Popular data services**, the names and descriptions of the datasets and example projects, the GIS Server Directory text and its error messages are now in Spanish, Portuguese and French. The dataset names under “What’s new” change too, and a dataset you add keeps the name its card shows. Data providers’ names, and the content of the example projects, stay in English.
- Fixed: the Ollama help in that window named a **Test Ollama** button. The button is called **Test connection**.
- **Choose what an embedded app offers.** A page that frames the whole of GISMap Online can now set this in the address. Nothing is saved in the browser.
  - `?news=0` removes “What’s new” from the side panel, along with its setting.
  - `?modes=briefing,tours` offers only those modes, in the menus, the side rail, the phone bar and **Share & export**. The names are `briefing`, `tours`, `cinematic`, `notes`, `field` and `classic`; `?modes=none` leaves only the map.
  - A link that carries a briefing, tour or field task still opens it. See [Embed a map](https://gismap.online/discover/embed/).
- **Brazilian Portuguese.** Choose **Português (Brasil)** under **Modes → Layout & display… → Language**, or add `?lang=pt-BR` to a link. It covers everything the Spanish interface does.
- **Guides in Portuguese.** The 12 guides that were in Spanish are now in Brazilian Portuguese too, at `/pt-br/`. Their links open the map in Portuguese, and each English guide links to both. They are machine drafts; no native speaker has reviewed them yet.
- **Spanish and Portuguese now cover saved maps, News and the Briefing tools.** These stayed in English whatever language you chose.
  - Saved maps: the “Your last map was kept” notice, Select project, recent sessions, versions, and the save time and date.
  - News: every story and release note, with dates in your language.
  - Briefing: the data table, filters, slide editor, slide types and templates, context panel, player and its settings.
  - The dashboard items in the Tools menu, “Untitled project” and the “Match Interface Skin” basemap are translated too.
  - Still in English: error messages, PDF contents and the step-by-step Briefing tutorial.
  - The translations are machine drafts that passed the automated checks; no native speaker has reviewed them yet.
- **The whole main screen now follows the language.** In Spanish and Portuguese, these were still in English:
  - **Modes → Panels**, and the buttons and tooltips on every side panel.
  - The Notes & Tasks and Tour panels, with the guide to making a tour and the chapter editor.
  - Layer cards and their “More” menus, the basemap, terrain and map engine lists, the map controls, and the attribute table.
  - Still in English: the content of most tool windows, such as the Print Editor, Charts, Spatial Analysis, Style and Dashboard Studio, and the prompt you copy for an AI chat.
- **News about the new languages.** “What’s new” in the empty side panel has a story and a release note on French and Brazilian Portuguese. Both open **Display settings**, where you choose the language.
- Fixed: Notes & Tasks said “1 items” in English when there was one.
- **Fixed: a blank page while a new version was being published.** A page opened in that minute could get old and new files that do not fit together. It now reloads itself once, and if that is not enough it says what happened and offers a **Reload** button. The address, with any shared map in it, stays the same.
- **3D hexagons and squares can show any number field.** In **Style → Advanced → 3D data view**, **Height shows** now lists the layer's number fields next to **Number of features**. Pick one, then choose its **Sum**, **Average** or **Highest** value in each cell. Before, the fields appeared only after picking “Sum of a field”.
  - **Cell width** and **Column width** take meters, kilometers, feet or miles. Changing the unit converts the number and leaves the cells as they are. The map legend uses the same unit, and it is saved with the layer.
  - A layer without number fields now says so.
- **Move through values: tide levels, years and other series.** In **Style → Advanced → 3D data view**, the new **Movement** plays 3D columns, hexagons or squares through several number fields in order. Fields that form a series are found for you, such as tide levels from MLLW to MHHW, or one column per year; or choose your own, in the order you tick them.
  - It can go back and forth, start again or play once, at the pace you set. A small player on the map pauses it, names the step shown and goes to any step. Nothing starts by itself when your device asks for reduced motion.
  - Each step rests on the values in the data. Heights between two steps are estimates, and the legend says so. All steps share one scale, so the same height always means the same value.
  - Saved in projects, share links and map descriptions (`view3d.play`).
- **Animated effects replace the flat symbol.** On point layers, an animated effect no longer has the layer's symbol in the middle of it. To see both, tick **Also show the flat symbols** under **Animated effect** (`showFlat` in a map description). Points that **Animate only where** leaves out keep their symbol, and a click still opens each point. Maps saved earlier follow the new rule too.
- Fixed: 3D data views counted codes for missing values, such as -9999, as real values. They are now left out, and the legend names the code.
- **20 new marker symbols, for hydrology and biology.** In a point layer's **Style** panel, **Marker symbol** has two new sets. **Hydrology** has water, river, lake, spring, waterfall, wetland, well, stream gauge, tide station and dam. **Biology** has microscope, DNA, cell, bacteria, virus, sample, animal tracks, nest, shell and coral. In a map description, use the name, such as `"marker": "tide"`.
- Fixed: in dark skins, the name of the chosen marker symbol was white on a pale background and could not be read.
- **Who makes GISMap Online.** A new page, linked from About, introduces its creator, Silas Toms, and Discover has a short version. He is also described in structured data and `llms.txt`, so search engines and AI assistants can say who is behind it.
- **How to make a tour, in the Tour panel.** An empty tour now opens with a short guide. It folds away once the tour has a chapter.
  - **Make it yourself** gives the five steps, from the first chapter to sharing.
  - **Ask an AI to make it** takes a description of your tour and either puts it in the Map assistant for you to send, or copies a prompt for any other AI chat. The prompt tells the AI how to write the tour as a link that opens here.
  - The Map assistant can now answer how to make a tour, step by step.
- **See-through panels.** Under **Display settings → Panels**, **Panel transparency** turns the header, side panels and docks into frosted glass, with the map filling the window behind them. It starts at 50%, which is also the most, so text stays readable over dark imagery. At 0% the panels are solid and the map keeps to the space between them; that is also the start on a device set to reduce transparency.
  - Opening, closing or widening a see-through panel leaves the map where it is, instead of moving it over.
  - The map still centers on, zooms to and exports the part the panels leave uncovered, on both map engines.
  - It applies to the computer layout. Phones already have see-through bars, and classic mode stays solid.
- **Fixed: long dialogs showed a shaded break across the middle.** Now only the content scrolls, and the title, the close button and the buttons at the bottom stay in reach.
- **Renamed:** the basemap “Skin (follows the look)” is now **Match Interface Skin**, because it takes its colors from **Modes → Interface Skin**. Maps and links that use it are not affected.
- **Your work is kept, even if you forget to save.** Close or reload the tab, and the app offers your last map when you come back. Everything it kept is in **Project → Select project**.
  - **Recent sessions** holds the last 5 maps you did not save as projects.
  - A saved project you changed without saving is listed twice, as **Latest version, Not saved** and **Saved version**, with the time of each and what differs. Opening the latest version never overwrites the saved one: only **Save project** does.
  - The bottom of the side panel says **Local autosaved**, **Saved** or **Unsaved changes**, with the time of the latest save.
  - Local files come back too, in sessions and in saved projects. Files up to 64 MB are kept as copies in your browser. Chrome and Edge can open larger ones from your disk again after asking; other browsers ask you to choose the file, and the layer returns with its style.
  - A map opened from a Smart image, a project file or a picture of a QR code is listed with that file's name.
  - Fixed: opening or creating another project, or changing the map engine, could empty the saved project that was open.
  - All of this stays in your browser. You can delete it, or turn it off, in the same list. Embedded maps keep nothing.
- **Search STAC catalogs of imagery.** Open **Tools → Search STAC catalogs…** and pick a server: Earth Search, Microsoft Planetary Computer, Copernicus Data Space, NASA VEDA, or the address of another. Choose a collection, an area, dates and the most cloud cover, see the scenes found, and add their footprints to the map.
  - A STAC link pasted under **Add data** opens the same search. The link of a collection or of a finished search fills in what it names.
  - Footprints are an ordinary GeoJSON layer that repeats the search, so they save, share and refresh. They show where and when scenes were taken; the images themselves are not drawn.
  - The search says when a server holds more scenes than were loaded, ignored the cloud limit, or can't be read from a web page.
- **Fixed: switching the map engine could lose a layer.** GeoJSON and WMS layers whose address does not show their type, such as a search or an API, disappeared with a message about an invalid ArcGIS resource.
- **Open GPX, FlatGeobuf, TopoJSON, GML and DXF files.** Drag one onto the map, or choose **Add data → Choose a file** in the Layers panel, on both map engines. The first one takes a little longer, while the reader downloads.
  - A file with several layers, or with points, lines and areas mixed together, becomes several map layers. GPX files give waypoints, routes and tracks.
  - DXF drawings do not say where on Earth they are, so the app asks for their coordinate system, and remembers it in the project.
  - TopoJSON saved as `.json` is recognized too. Files are read in your browser and are not uploaded.
- **Choose the unit for distances in Spatial Analysis.** Buffer, Density clusters and the hexagon side in Hexagon binning now take kilometers, meters, miles or feet. Changing the unit converts the number you typed, and the result message uses the same unit. The choice stays until you reload the page.
- **Spatial Analysis errors are hard to miss.** When an analysis cannot run, a warning at the top of the panel says which one and why, and a red band runs down the panel's right side. Both go away when you change the form or run it again. Before, the message was small gray text under the button.
- **Open GeoPackage files.** Drag a `.gpkg` file onto the map, or choose **Add data → Choose a file** in the Layers panel. Each vector layer in it becomes a map layer, on both map engines.
  - Files in other coordinate systems are converted for you. A message says when a layer uses an older system that may be drawn out of place, and when something in the file was left out.
  - The file is read in your browser and is not uploaded. For less common coordinate systems, only the system's code is looked up online.
  - Project packages (`.gisx`) carry GeoPackage files, like other local files.
- **37 new interface skins, for places and for map subjects.** 25 are from around the world: four for each continent and one for Antarctica, each with colors from a landscape, a material or a craft, and a thin patterned band under the header. Every skin has a light and a dark version, matches the Skin basemap in MapLibre, and gives PDF reports its colors.
  - Africa: Erg, Rift Valley, Indigo Market, Fynbos. Asia: Celadon, Monsoon, Tilework, Terrace View. Europe: Aegean, Fjord, Heathland, Alpenglow. North America: Redrock, Boreal, Tallgrass, Cenote. Oceania: Outback, Barrier Reef, Tussock, Atoll. South America: Altiplano, Canopy, Patagonia, Calçada. Antarctica: Ice Shelf.
  - 12 are for what a map is about: Arboretum (trees), Field Guide (wildlife), Watershed (rivers and water), Soundings (sea depth), Granite (elevation), Core Sample (geology), Seismograph (earthquakes), Fire Lookout (wildfire), Isobar (weather), Almanac (farms and crops), Timetable (transport) and Tally (population).
  - **For this map**, at the top of **Modes → Interface Skin**, suggests up to three skins that suit your data and the place in view, and keeps up while a map loads. It looks at the center of the map and at the names, shapes and fields of the layers that are switched on. This happens inside your browser, reads no rows, and never changes the skin by itself.
  - The skins are now grouped, with one group open at a time, on computers and phones. On phones, choosing a skin no longer jumps the list back to the top.
- **New looks for three live examples.** USA Wildfires, PM2.5 and Earthquakes now open in a skin that suits them (Fire Lookout, Isobar and Seismograph), with a legend, colors that carry meaning and a chart in the same colors.
  - Wildfires shows wildfires as flames and planned burns as green dots; before, both were drawn as fires. Perimeters now show at every zoom, and the chart ranks the largest incidents.
  - Earthquakes has a chart for the first time: a histogram by magnitude. Marker size and color show magnitude.
  - PM2.5 colors stations by concentration and compares the 12 countries with the highest medians.
  - Adding one of them to a map you have already begun keeps your skin.
  - On phones, the legend stays closed so the map is in view, and the tutorial leaves out the step about the chart, which phones do not show.
- **A stronger fire symbol.** The fire marker and the animated flame are redrawn, and the animated flame on fire points is no longer upside down.
- **Clearer charts.** Histograms use round steps, such as 4.5–5. Box plot whiskers stop at 1.5 times the box height, so one extreme reading no longer flattens the chart; the tooltip still gives the lowest and highest. Bars and boxes take the map's colors in more cases.
  - Fixed: chart titles were in capitals, which turned µg into MG.
  - Fixed: on the ArcGIS engine, some charts on feature services failed with "Unable to perform query", and charts of large services used only the first page of records.
  - Fixed: on the MapLibre engine, a map that opened together with its legend could be cut off at the side.
- **World prototype: the whole Earth in 3D, with LiDAR.** Choose it in the **Map engine** menu. It opens in a new tab at the same place, with your map's point clouds, GeoJSON and feature layers, and your map stays as it is. It needs WebGPU.
  - Terrain, aerial pictures, buildings, place names with peak heights, and sun, shadows and haze for any day and hour. Walk through a street, circle a place, measure in 3D, save a picture or film a turn.
  - LiDAR streams from about 3,300 USGS and NOAA surveys. One of the newest at a place loads by itself. Color points by photo, height, height above ground, class, intensity or return, and hide classes.
  - Paste a rockyweb.usgs.gov address to open the streaming copy of that survey. Web pages cannot read rockyweb itself, and about one project folder in five has no copy: for those, download a LAZ file and drop it on the page. COPC and EPT addresses and local LAZ, LAS and GeoJSON files open too.
  - Raise areas and points by any number in your data.
  - World has the map's header, icon rail, side panel and map buttons, and all 50 interface skins, light or dark, with your own accent colors. It opens in your map's skin and keeps the one you choose there. Skins change the panels and buttons, never the 3D view.
  - Guessed building heights are hatched, and so is estimated ground. **Survey ground** builds the bare ground of a small site and says how close it is to points kept aside.
- **What's new** shows the new skins: a story, two of them each day under **Try a new look**, and an entry in **Just released**.
- The names in the **Map engine** menu no longer have dashes: **ArcGIS 3D scenes** and **MapLibre open 3D maps**.
- **Fixed: tutorials.** The orange outline no longer draws over open menus and lists.
  - The outline follows panels as they open, close and scroll, and hides when what it points at is out of view. Before, it stayed behind on the map.
  - The tutorial's card no longer covers the thing it explains, such as the Legend.
  - A step about a layer opens the **Layers** panel if you had closed it, and the last step of an example outlines the **Style** button instead of the layer's name.
  - Escape closes an open list before it closes the tutorial.
- **Simpler Display settings.** The settings are in four short tabs, **General**, **Map**, **Panels** and **Map clicks**, each a plain list with the name on the left and its control on the right. **Save settings** is always in view.
  - A setting that depends on another, such as the distance for closing Map Insight, is dimmed while the other is off.
  - The crosshair setting shows only on the ArcGIS engine, the only one that draws it.
- **Dashboard Studio opens with your map.** Its first screen has the application's own header and logo, which leads back to the map, and shows a picture of your current map with **Use this map** and **Blank dashboard** beside it. The templates are on the same screen, each drawn with your map in its place.
  - Fixed: in the dark version of the default skin, the studio's main buttons had white text on pale green.
  - Fixed: leaving the studio from **Dashboards**, with a dashboard open, left the page without its map.
- The note under **Map engine** in the **Map** menu is now a tooltip.
- **Shorter menus on phones.** Each part of **Menu** opens to a few common items, with the rest in sections that start closed. One section is open at a time, and the list scrolls to show what you opened.
  - Items the phone already has close by are no longer repeated: the modes and tools in the bottom bars, and the link, QR code and PDF choices inside **Share & export**.
  - **More** has three short rows, with the skins in a section you can open. A layer's **•••** menu uses two columns, so all of it fits on screen.
  - Map Notes is now for computers only: its button no longer shows in Map Insight on phones. Notes already in a project are kept, and Field Notes stays on phones.
  - Fixed: scrolling the menu with a finger left an item looking selected.
- **More map on phones.** The map now fills the screen and shows, softly blurred, through the top bar, both bottom bars and the sheets and menus that open from them, to match Map Insight. If your device asks for reduced transparency, they stay solid.
  - The mode or tool that is open has a soft tint and a bolder name instead of a solid block. Fixed: the current mode lost its mark after you chose something in **Menu**.
  - The coordinates and zoom move over when Map Insight reaches down beside them, instead of being covered.
  - In Map Insight, values now stand out from their names, and attributes scroll without a slider; the last lines fade while there is more below.
  - Map credits now sit above the bottom bars, where they were hidden before. In the MapLibre engine they fold into an **i** button after a few seconds.
- **Stream large point clouds.** Add a COPC file (`.copc.laz`) or an EPT dataset (its `ept.json` address) and the map loads only the detail the view needs, so clouds of billions of points open in about a second. A COPC file on your computer streams the same way, without being uploaded or read whole.
  - Point clouds are now decoded in the background, so the map keeps moving while a large LAZ file is read.
  - **Style** on a point cloud changes color, point size and shape, classes and elevation limits at once, with no reload. Colors can also follow the return number. The panel sets heights and the coordinate system too.
  - Links and map JSON accept the new `scene3d` options `hideClasses`, `elevationRange`, `colorRange` and `pointShape`, and `layers.update(id, { scene3d })` restyles a cloud in an open page.
  - LAS files whose coordinate system also names a height system are now placed correctly; before, some failed to load. The height offset now also applies to data set on the ground.
  - A project package stops with a clear message when the map's local files pass 1 GB, instead of running out of memory.
- **Photographic captures on the map.** Add a 3D capture made from photos (a Gaussian splat: `.spz`, `.sog`, `.splat`, `.ksplat`, or a splat `.ply`) from a file or link, and it stands among your map layers, hidden by hills, buildings and point clouds in front of it.
  - A new capture starts in the middle of the map. **Style** places, turns, tilts and sizes it, and can set its lowest part on the ground.
  - Map JSON and links accept the layer type `splat`, with `scene3d` options `anchor`, `heading`, `pitch`, `roll`, `scale` and `upAxis`. Captures on your computer travel in project packages.
  - **Line up with matching spots** in the **Style** panel: click the same spots in the capture and on the map or a point cloud, three or more, and the capture is moved, turned and sized to fit. The panel shows how far apart each pair is left, and the typical error, in meters. With four pairs or more it also tests the fit by leaving each one out. **Put it back** returns to the earlier placement.
  - Projects, share links and map JSON keep the matching spots (`scene3d.matching`). The legend and the layer list show how well each capture is placed: its error in meters and how many spots it rests on, or that its placement has not been checked. The error is measured again whenever the map opens or the capture is moved.
  - Captures draw on the MapLibre engine's flat map. They show how a place looked; don't use them as a survey.
- Fixed: point clouds, 3D models, below-ground layers, captures and 3D effects stood slightly too low against 3D terrain, by 0.11% of the ground's height: 9 cm at 80 m above the sea, 1.7 m at 1,500 m.
- Fixed: opening a tilted project in high country, after moving around the map, could show a blank map or look past its layers.
- **What's new, in the side panel.** The space under an empty **Layers** panel now shows an illustrated story, interface skins to try with one click, public datasets to add, and recent releases. It changes from day to day.
  - It folds to one line once the map has layers.
  - Turn it off with **Hide news**, or in **Display settings** with **Show news and ideas in the side panel**. The choice is saved in your browser.
  - It doesn't show on phones, in embedded maps, in shared tours, or on installations with their own name. Its text comes with the app: nothing is downloaded from a news service and nothing is tracked.

- **A simpler start, and less to look past.** GISMap Online now opens straight on the map. An empty **Layers** panel offers two ways in: **Add data**, one field for any link plus **Choose a file**, and **Try an example**. The welcome panel no longer opens by itself; open it from the left rail, **Tools → Open welcome panel**, or `?welcome=1`.
  - The row of tabs above the left panel is gone, because the rail already does its job. Choose the open item on the rail again to close the panel and give the map the space.
  - Layer cards keep **Zoom**, **Table** and **Style** in view. Filter, labels, charts, 3D, refresh, **Remove layer** and the rest are in the card's **⋯** menu. **Create from filter** is now called **Save filtered layer**.
  - In **Tours**, click the tour's name to change it. A new tour has one button, **Add chapter**; once it has chapters, **Present** comes first. Chapters can be moved up and down. **Tour settings** and **Share & export** are in the **⋯** menu beside the name.
- **Your logo on briefing slides.**
  - Each slide shows the logo from **Installation branding**, at the top left of its text. On phones it sits at the top of the slide's card.
  - In the briefing player, **Settings** has a **Logo** choice: top or bottom, at the left, center or right, or **Hidden**. The choice is saved with the briefing and goes along in its share links.
  - **Settings** now opens beside the slide's text on a computer and under its button on phones, so you can see the logo move.
  - Fixed: on phones, the slide count covered the first line of a slide without a map.
- **Map Insight shows more map.**
  - The window is frosted glass: the map shows through, blurred enough to read over. Docked beside the map on a computer, it stays solid.
  - On phones it is only as tall as what it holds, so the map continues below it.
  - The title is one small line beside the buttons, and **Zoom**, **Observation** and **Map Note** share one row. In a narrow window they show as icons. **Add to selection** and **Save this feature** are in the row's **⋯** menu.
  - The grey bar on the right edge, which looked like a slider, is gone on phones, and the list of clicked features scrolls sideways only. In a narrow window, features from the same layer are numbered, so you can see how many there are.
  - Fixed: with Map Insight docked right or top, the map controls covered its close button.
- **Field Mode has a way back, and a map.**
  - A **‹ Map** button at the top takes you back to the map you left, with its layers and view. Before, opening Field Mode closed the map, and layers you had added were gone when you returned. Layers from files on your device still have to be opened again if the browser has let go of the page.
  - A note you are still writing is kept while you look at the main map.
  - **Show map** puts a map above your notes and tasks. Tap it to place the note you are writing, or use your location. Tap a marker to find its note or task, or choose **Show on map** on one. It uses the engine, basemap and area of the map you came from, without its layers. The map is optional, loads only when you ask for it, and needs a connection.
  - Fixed: after being opened only once online, Field Mode could not start without a connection, because some files it needs were missing from its offline copy. If you already use Field Mode, open it twice while online to get this version.
  - Fixed: the map in Field Mode was always a plain OpenFreeMap one, whatever engine and basemap the main map used. Opened directly, Field Mode now uses the ones saved in your browser.
  - The **‹ Map** button is smaller.
  - Fixed: **Record voice** reported an error although it had started recording.
- The [AI GIS page](https://gismap.online/ai-gis/) now says that GISMap Online has a hosted MCP server, in English and Spanish. It used to answer "No" when asked whether an agent can call a hosted API. The agent skill's API notes are corrected too.
- Fixed: in the **Steeler** skin on phones, the selected button in the bottom bars was white on white.
- **Phone screens you can read and tap.**
  - Fixed: in **Interface Skin**, small colored boxes stayed in place while the list scrolled under them.
  - Fixed: opening a sheet could draw an orange line across its top, and **Briefing** had an orange stripe down its side.
  - Fixed: the attribute table opened behind the **Style** sheet. Now whichever you opened last is in front, and the other comes back when you close it.
  - Fixed: map controls were squashed when a sheet was open, and messages covered the menu's title and close button.
  - The empty band at the top of the **Places**, **Bookmarks**, **Draw**, **Layers** and **Intel** sheets is gone. It is also gone from the left panel on computers.
  - Fixed: with no layer loaded, **Briefing** squeezed six buttons into one row and cut off their names. They now sit in the sheet with room for the whole name.
  - Text and buttons are larger in layer cards, the attribute table, menus, bookmarks and briefings. Sheets no longer repeat their title.
- **Clearer dialogs.** **Add data** now shows its two choices as separate cards, **Paste a link** and **Open a file from this device**, each with its own button.
  - Dialogs share three text sizes: one for the title, one for text and controls, and one for notes. The line above a dialog's title is plain text rather than tiny capitals, and buttons in a dialog are all the same size.
  - Notes and fields no longer sit against the control below them, and dropdowns in **Animate a layer** keep one height.
  - In the default skin, panel and dialog headings use the interface font. The serif is kept for titles you write, such as tours and briefings. Other skins keep their own headings.
- Fixed: in the other skins, secondary buttons such as **Choose a file** showed the browser's gray instead of the skin's colors, and were hard to read in some dark versions.
- Fixed: after renaming a tour, the first click on another button in its panel was sometimes lost.
- Fixed: in the **Steeler** skin, main buttons no longer show white text on cream. Tour buttons are easier to read in the dark version of every skin.
- Fixed: map links, examples and dashboards with a layer of more than 50,000 features, such as the **Historical Quakes** and **NDFD Wind Gusts** examples, no longer open with "Some of this map could not be shown". The layer was on the map all along. A plain notice now says how many features are shown. Layers that really fail are still reported, and a briefing link still needs its whole layer.
  - The **Historical Quakes** example opens over Japan, close enough for its publisher's zoom limit to show the earthquakes.
  - For scripts and agents: `layers.add` now adds such a layer with `truncated: true` instead of rejecting it.
- Fixed, for scripts and agents: `layers.list()` reported a `featureCount` of 0 for a layer added from the app, and for every layer but the first of a service with several. A refreshed layer, or a very large one given a new filter, kept its old count. `featureCount` is now `null` while features load and is counted again when they arrive or change.
- **Select by location in very large services.** Tools → Spatial Analysis → **Select by location** now works on service layers with hundreds of thousands of features, however little of them the map shows. The service narrows its features to the area around your overlay, and your browser checks each one exactly, a page at a time. The panel shows how many have been checked and found. Up to 100,000 features near the overlay can be checked, and up to 20,000 kept. The result records where it came from, without sign-in details.
  - An overlay that crosses the 180° line, such as the US states with Alaska, reaches a pole, or has more than about 65,000 vertices cannot be searched this way. Layers of up to 20,000 features still give the full answer with it; for a larger one, the panel says what to change.
  - **Cancel** in Spatial Analysis stops a running analysis while it reads its layers. For scripts: `signal` in `analysis.run`, and `candidateCount` on the result. Calls without an `output`, and shared maps, still get the earlier whole-layer result when the area cannot be searched.
- **Memory & performance, for phones first.** GISMap Online now chooses how much to load for the device it runs on, and **Tools → Memory & performance** shows what is using memory.
  - The panel lists each layer, the basemap and the query engine with an estimated size. **Free up memory** clears copies the map can fetch or draw again; it never removes a layer. Each layer has **Hide** and **Remove**.
  - **How much to load** offers **Automatic**, **Save memory**, **Balanced** and **Full detail**. The choice stays on the device and is never part of a project or shared map.
  - On phones and tablets, layers show fewer features at once (up to 15,000 on a phone, 30,000 on a tablet), hidden layers give back their drawing copies, and files, point clouds and effects have lower limits. A layer cut short says so and how to see more. Computers keep the feature and file limits they had, and share up to 8 download requests between layers. The exceptions are those whose browser reports 4 GB of memory or less, and any that lose the map's graphics memory, which use tablet limits until the tab is closed.
  - The map now recovers when a phone's browser takes its graphics memory back: layers, 3D columns and 3D models are redrawn, with lighter settings for that tab. On a phone those leave out terrain. If that fails, a notice offers to download the project before reloading. If the page was closed for lack of memory, it opens again with lighter settings.
  - On phones and tablets, layers and exports that load together share a few requests instead of each opening its own. GeoJSON addresses, point clouds and 3D models now have a size limit on every device.
  - For scripts and agents: `gisMapOnline.memory` (`status`, `trim`, `setMode`), and `truncated` on each layer's information, true when `featureCount` covers only part of the layer.
- **A seasonal example: Oakland's trees, dressed for Christmas.** A new card on the [Examples page](https://gismap.online/examples/) draws all 68,297 trees in Oakland's public tree inventory (August 2023, stumps left out) as Christmas trees with blinking lights, bigger for bigger trunks, opening over Lake Merritt. It is also in the starter catalog, under **Example projects**.
- Fixed: the **Historical Quakes briefing tutorial** no longer stops at step 3 on phones and portrait tablets. Step 4 waited for the desktop Data panel, which those screens don't have; it now shows the same controls on the briefing's **Features** tab, brings the briefing back after the Source and Style steps, and highlights **Preview slides** and **Share** at the end. On desktop, step 4 now opens the Data panel if you had collapsed it, which stopped the tutorial the same way.
- Fixed: **marker symbols now draw on the map.** The Fire, Sensor, Quake and Place symbols in a point layer's **Style** panel did nothing in the default MapLibre engine, which drew circles instead, and picking one turned off **Size by value**. They now draw in both engines as soon as you pick one, keep **Size by value**, show in the legend, and are saved and shared with the map. In a map description, add `"marker": "fire"` (or `sensor`, `quake`, `pin`) to a `simple` or `graduated-symbols` style.
- **28 new marker symbols.** A point layer's **Style** panel now groups its marker symbols and adds five sets: **Agriculture** (crop, orchard, livestock, farm, tractor, irrigation), **Forestry** (conifer, broadleaf, seedling, timber, logging), **Plants and fungi** (flower, leaf, grass, cactus, fungi), **Animals** (mammal, bird, fish, reptile, amphibian, insect) and **Industry** (factory, mine, oil and gas, power, wind turbine, storage tank). They work like the first four: one symbol for the layer or **Size by value**, in both map engines, in the legend and in shared maps. In a map description, use the name, such as `"marker": "conifer"`.
- **A picture per category.** On point layers, **What varies → Category color** in the **Style** panel now offers a symbol beside each category, so one layer can show birds, fish and trees with their own pictures. Pictures apply right away and mix with circles, and they show in the legend, in printed and movie keys, in both map engines and in shared maps. In a map description, add `"markers": { "Oak": "broadleaf" }` to a `categories` style. As before, only the most common categories get their own style and the rest draw as "Other".
- **38 more marker symbols and 10 that move.** New sets: **Manufacturing**, **Firefighting**, **Police**, **Coast guard**, **College campus**, **Stores and groceries** and **Real estate**. The new **Animated** set has a tractor, lawn mower, car, truck, bus, police car, fire truck, ambulance and helicopter with turning wheels, flashing lights or spinning rotors, and a Christmas tree with blinking colored lights. They move in the MapLibre engine and stop when off screen, when their layer is hidden, or when your device asks for reduced motion. The ArcGIS engine, print and PDF draw them standing still. Every built-in symbol works in map descriptions by name, such as `"marker": "christmastree"`.
- **One Style panel instead of three.** A layer's **Style** button now opens one panel with two tabs. **Style** holds the flat look: what varies, colors, symbols, sizes and classes, now with the number of classes, the break method and a way back to the **Original style**. **Advanced** holds everything else: 3D, animated effects with suggested animations, below ground, filter, saved styles and sharing. It replaces Cartography Lab (now **Tools → Advanced style**) and the separate **Animate** button. Changes draw as you make them; turn off **Live preview** to use **Apply style** instead. Changing colors no longer removes a layer's 3D chart.
- **Select records and turn them into a new layer.** The attribute table has checkboxes, one per record and one per page, and **Select all matching**. The selection holds across pages, searches and filter changes, and a map click can add to it. **Create layer from selection** copies those records to a temporary layer with its own table, style and filter, which stays when the original is filtered or removed. **Save selected as GeoJSON** downloads them, and **Export data** gains **Selected features**.
- **Analysis results are layers you can build on.** Each result has its own name, table and history, says whether it is **Temporary** and **Complete**, and offers **Save GeoJSON** and use in the next analysis. Results with the same title are kept apart in projects and `.gisx` packages.
- **Exports and analysis read the service in full detail.** They no longer wait for the layer to draw, stop at what the map had loaded, or use the simplified outlines drawn on the map. Exported lines and polygons are therefore much more detailed, and their files larger: the 23,334 California Historic Fire Perimeters are now 218 MB as GeoJSON, up from about 25 MB. Coordinates keep seven decimals, about 1 cm. On the MapLibre engine, dot-density points land in slightly different places than before, and both engines now give the same ones. Exports take up to 500,000 features or 512 MB as GeoJSON, and 100,000 features as KML or KMZ (256 MB of data) or Shapefile (a 512 MB file).
- **Shapefile exports are complete, and large ones work.** A layer that mixed single-part and multi-part polygons lost all the single-part ones: the California Historic Fire Perimeters came out with 1,760 of their 23,334 fires. Line layers came out damaged. Both are fixed, so **export again any polygon or line Shapefile you made here before**. The conversion now runs in the background, without freezing the page: all the fire perimeters take about 3 seconds once downloaded, down from about a minute. Field names that shorten to the same ten characters are numbered instead of repeated, accents are kept, and multipoint features and records without a shape are included.
- Opening a project that would replace temporary layers now asks first.
- Fixed: on the MapLibre engine, analysis limited to the map view now uses the features of a local file whose shapes are in view, not those whose bounding box is.
- On the ArcGIS engine, removing a local file releases its memory.
- For developers: `gisMapOnline.selection` (update, snapshot, clear, count), `layers.extract`, `working.cancel`, and `analysis.run(..., { output: { kind: "temporary", title } })`, which needs complete input unless `allowIncomplete` is true. Existing `analysis.run` calls and shared maps behave as before.
- **Large service layers no longer pile up in memory.** On the MapLibre engine, the memory a big ArcGIS layer used was not released when the layer was removed, so adding and removing layers made the tab steadily heavier. It is now released.
- **Removing a layer, changing its filter or switching map engine cancels its download.** Requests used to carry on in the background. Line and polygon layers are also downloaded once instead of twice.
- Fixed: when a switch of map engine is refused, for example because a local file is on the map, the **Map engine** menu goes back to the engine in use. It used to keep showing the one you did not get.
- Fixed: on phones, the attribute table opens below the app header, which used to cover its title and close button. Its resize handle now responds from the first drag.
- Fixed: on larger screens, an attribute table docked to the top, left or right opens below the app header, which used to cover its title and close button. Resizing a table docked to the top no longer moves it back to the bottom the next time the app opens.
- Fixed: on the ArcGIS engine, a layer in a shared map link sometimes failed to load with "r is not a constructor", along with the analysis steps that used it. The Turf and H3 analysis libraries could register with the ArcGIS SDK's own module loader when they loaded together, and the SDK then used one of them in place of its own code. They now load without touching the SDK's loader.
- Fixed: on the ArcGIS engine, charts came up blank, or as plain bars instead of the interactive version, because the ArcGIS SDK's module loader took the chart library for itself. A chart could also break the next ArcGIS layer. Charts now draw the same on both engines.
- Fixed: after switching from ArcGIS to MapLibre without reloading, 3D models and point clouds in a projected coordinate system could not be placed. Loading MapLibre, deck.gl, D3 or the LAZ decoder can no longer stop an ArcGIS layer or tool from loading after a switch.
- **Georeferenced PDF (GeoPDF) switch in the Print Editor.** Flat, north-up map PDFs already carried map coordinates, so QGIS, ArcGIS and Avenza open them in place, but nothing said so. The switch is on by default and remembered, and a line under it says whether this map will be georeferenced. If the map is tilted or rotated, **Flatten the map** fixes it. In `gisMapOnline.print`, `georeference: false` turns it off, each PDF result has `georeferenced`, and `warnings` says why a map or bookmark page was skipped.
- Fixed: on the ArcGIS engine, the 3D option for point layers drew nothing. **Style → Advanced → Show as 3D columns** now raises each point into a column whose height follows a number field or is fixed, keeping the layer's colors, categories and classes. Height and width start at sizes you can see at the current zoom. Turning it off brings back the earlier style, or plain markers in the same colors once the map has been closed and reopened. The stacked and timeline charts, which need polygons, are no longer offered for points, and the **3D columns** style suggestion works.
- Fixed: layers styled by category keep their categories in more places. On the ArcGIS engine, print layouts and movies listed only the "other" symbol in their legend. On the MapLibre engine, many published services with categories, such as wildfire perimeters or hurricane positions, drew in one color with no legend classes; they now show the publisher's colors, and, as in ArcGIS, features outside every category are hidden when the service gives no symbol for them.
- Fixed: on the ArcGIS engine, which draws a globe, a PDF of a zoomed-out map carried coordinates that did not match it. A map about 20° wide was off by up to 5% of its width, and one of a whole continent by far more. Those PDFs are now left without coordinates, in the Print Editor, the Share **Map PDF** and location reports.
- Fixed: on the ArcGIS engine, the **Field sheet** put its longitude and latitude ticks in the wrong places on a zoomed-out map. Each tick now sits where that line really crosses the edge of the map. On a map across the 180° line, such as the Pacific, the longitudes are now right on both engines: ArcGIS drew none, and MapLibre labelled 160°W as 200°E.
- **3D data views, drawn with deck.gl.** On the MapLibre engine, any layer with features can now stand up as **3D columns**, **3D hexagons**, **3D squares** or **3D arcs**: **More layer tools → 3D view**, or **Style → Advanced**. Columns take their height from a number field; hexagons and squares show a count, sum, average or highest value; arcs follow lines end to end, or join points to their destination fields. Heights are proportional from zero, stand on the 3D terrain, and are explained in the map legend. Click a shape for its values. Saved in projects, share links and map specs (`view3d`). deck.gl downloads only when the first 3D view is drawn.
- **MapLibre is no longer labelled a preview** in the map engine list.
- Fixed: the **Basemap** list under the layers kept the previous engine's basemaps after switching map engine. It now lists the ones the current engine draws.
- **Animated effects that read your data.** On layers with fields, an effect's color can now come **By field**: a color range for numbers and dates, one color per category, or the layer's own colors. **Flame height** (or **Effect size**) can follow a number or date, and **Animate only where** limits the effect to matching features while the layer still shows the rest. Borders and interiors can read different fields. The map legend, prints and movies explain the colors, sizes and filter. Works in layer styles and Cinematic tracks on the MapLibre engine.
- **Border and interior for animated effects.** On polygon layers, each animated effect now has a **Border** and an **Interior** you can switch on or off, each with its own color. Turn on **Interior** with **Flames** to set the whole area alight; other effects fill it with their own snow, rain, pulses, water, lava or a soft glow. Existing maps look the same: only water starts with its interior on.
- **Pick an effect's color.** Layer styles, Cinematic tracks and drawings share one color control: **Default**, six ready-made colors, or **Custom**. Flames, lava and seismic pulses now take the chosen color; before, they ignored it. An effect left on **Default** keeps its own colors when you switch to another one.
- **three.js 0.188.0.** 3D models, point clouds, below-ground layers and cinematic effects now draw with three.js 0.188.0 (was 0.170.0). glTF models and PLY meshes now reflect ambient light: metal that used to draw black in shadow shows its own color, and dark glossy surfaces look clearly lighter. PLY files that store coordinates as doubles or whole numbers still draw and place correctly.
- Fixed: the **Welcome** button now shows in the left toolbar when a map opens from a shared link. The welcome panel stays closed on those links, and until now there was no button to open it.
- **Delete saved projects.** **Project → Delete projects…** lists the projects saved in this browser and deletes the ones you choose, after a confirmation that names them. With more than 10 saved, tick several or **Select all** and delete them together. If the project you have open is deleted, it stays on the map, unsaved.
- **The coordinate readout moves to the lower left, and can be moved.** The map's coordinates and zoom readout sat in the lower right, on top of the "Made with GISMap Online" credit and the map attribution. It now sits in the lower left by default and rises just above anything that runs under it (MapLibre's attribution when it widens on a narrow map, ArcGIS's attribution strip, the phone tool bar, the flow-map card and the briefing dock's camera buttons), with toasts above it. **Display settings → Coordinates and zoom readout** puts it in the lower left, the lower right (above the credit) or hides it, and the choice is saved in this browser.
- **Example projects in the starter catalog.** **Open starter catalog** on the welcome panel (also **Data → Popular data services** and **Try an example**) now leads with eight finished examples: two briefings, a guided tour, a map with linked charts, an animated map, two 3D maps and a hexagon analysis. Each opens as a new project, asks before replacing a map with something on it, and never writes into a saved project. The data services are still listed below them.
- Fixed: a saved project no longer opens by itself. The plain address starts with a blank map and the welcome panel; **Project → Select project** opens a saved project.
- **The right menu for connecting an AI model.** The AI connection guide, an AI guide's FAQ, two Ollama error messages and the README said **Project → Configure AI**; they now say **Tools → Connect to AI**, where the app puts it.
- **Print and share, step by step.** A new [tutorial](https://gismap.online/guides/print-share/) walks through the Print Editor: its nine layouts (reports, posters, wall maps, field sheets, slides and more), titles, margins and borders, the QR code, north arrow and scale bar, one page per bookmark, and PDF and Smart Image downloads, then links, QR cards, the device share menu, embeds and data export. The beginner course gains **Level 1b: Print and share your map**, which teaches the parts of a printed map and has students print a report, an atlas and a Smart Image of their Level 1 map. Both are on the Tutorials page.
- **A beginner course, from zero to dashboard.** [`/guides/course/`](https://gismap.online/guides/course/) takes someone with no GIS knowledge through one project, a live map of the month's earthquakes. It starts with the basics (what GIS and "client side" mean, saving locally and as files, the file formats the app saves and opens, links and QR codes, finding data). Then come seven levels: a first map with two data services, a custom skin and both kinds of save; a guided tour; a cinematic map; a briefing; linked charts; an AI chatbot (local Ollama or an online provider); and a dashboard shared to a phone. Each level says how its result is saved and shared, and ends with self-check questions. The course has teacher notes, leads the Tutorials page and is a topic on the Guides and Examples pages.
- **Map layer filters in Dashboard Studio.** The Filters tab now lists each map layer's own filter (the one set on the map), above the dashboard's chart filters. **Edit** opens the map's filter dialog over the studio and **Clear** removes it; either way the map and every widget on that layer update at once.
- **Dashboard looks: fonts, colors and effects.** A new **Style** tab in Dashboard Studio offers six ready-made looks (Radar scope, Terminal, Blueprint, Field journal, Bulletin and Stencil), then lets you change each part on its own: fonts for titles, text and numbers (24 choices, loaded only when used), seven colors, and effects (background texture, dashed or no widget borders, square or round corners, spaced capitals, glow, and a map tinted to the accent color, darkened or lightened to match the look). A basemap picker sits beside the effects. It warns when text gets hard to read. The look applies to the dashboard canvas only, so the studio's own panels stay readable. Looks are saved with the dashboard and travel in exported files, share links and QR codes; an unchanged look travels as its name. Agents set looks with `dashboard.setStyle`, and `dashboard.describe` lists the choices. Fonts and effects come from fixed lists and colors must be `#rrggbb`, so a file or link can't put its own CSS or font address into the page.
- **Widget filters.** Any widget that shows records (metrics, charts, tables, filter lists) can have its own filter, built with the same conditions as the map's filter, under **Widget filter** in its settings. It narrows only that widget, on top of the layer's filter and the dashboard filters, and the widget's note says so. The Filters tab lists every widget filter with Edit and Clear; widget filters are saved with the dashboard, in exported files and in share links, and agents can set them with `dashboard.setWidgetFilter`.
- **AI native, in the header.** A new **AI** link in the site header (IA on Spanish pages) opens `/discover/ai/`, now the story of how GISMap Online is AI native by design: why it works, the ways in (MCP server, agent skill, agent guide, an AI model inside the app), all 14 recipes, the worked AI examples, the AI guides and GISMap SI publishing. The Examples page and the AI guides topic link to it.
- **MCP server and languages on the AI page; a languages tutorial.** `/discover/ai/` gains a section on the GISMap Online MCP server and an "In your language" section. The new [languages tutorial](https://gismap.online/guides/languages/) shows how to switch the interface language, share a link that opens in a language (`?lang=es`), and label layers in the language of your data; it says plainly that choosing the basemap's place-name language isn't offered yet. The agent skill (0.4.3) tells assistants about `?lang=es`.
- **Step-by-step tutorials for every mode, and a Tutorials header link.** New guides walk people through a standard interactive map, a briefing, a guided tour and a cinematic animation, each linking its in-app tutorial and the agent recipe for the same result. They lead the Guides page as "Step-by-step tutorials", and `/discover/learn/` (now linked as **Tutorials** in the header) opens with a "Learn each mode" section.
- **Guides by topic, and a YouTube channel.** The guides on `/guides/` and `/examples/` are grouped into AI, 3D, data and viewers, and making and sharing maps, each with related links (the agent skill and recipes, the 3D strata technique, the PostGIS tutorial, the data catalog, save and share). Every footer now links the [GISMap Online YouTube channel](https://www.youtube.com/@GISMapOnline).
- **One Examples page.** The ready-made maps from Discover's Examples page (fires, Arizona geology, Ventura hexagons, the Oxnard report and more) and the map engine comparisons now sit on `/examples/` with the AI examples, tours, field tasks, data catalog and guides, with links to each section at the top. `/discover/examples/` redirects there, and every header's Examples link goes there. The agent skill (0.4.2) points there too.
- **One look across the site.** Discover, the examples, guides, recipes, the agent skill and policy pages now share one stylesheet, header and footer: the logo and the same navigation (Open map, Examples, Guides, Discover, About) on every page, the policy links in every footer, a favicon everywhere, and dark mode that follows your system.
- **New example: California animated fires, 1960s.** The Examples gallery opens CAL FIRE's 1960s fire perimeters in red, with the animated flame effect, over 3D terrain.
- **A shared map link names the project.** A map shared from the app now opens with its name as the project name, not "Untitled project", as map-spec links already did.
- **Open a dashboard on a phone with a QR code.** **Share** in Dashboard Studio makes a link and QR code holding the whole dashboard, with the map's layers, styles, basemap and view. Nothing is uploaded.
  - A shared dashboard opens finished, in its phone layout on a small screen. It is saved in the viewer's browser only if they choose **Edit**.
  - Files on your device can't travel in a link; the dialog names them, and says when widgets still need setup.
  - **Preview** on a phone now uses the phone layout too.

- **Connect your AI** on the welcome panel opens the setup steps for the [GISMap Online MCP server](https://mcp.gismap.online/). The AI guides, Discover, About, agent recipes, agent skill page and README link to it too.
  - The application manifest has an `mcp` block with the server's address, transport and capabilities.
  - Fixed: the Claude guide said there was no hosted connector for Claude.
  - The AI examples page has current setup steps for Claude and VS Code, and new ones for ChatGPT and Codex.
- Fixed: an automatic save no longer drops a saved project's layers that could not be loaded, such as when you are offline or the layer came from a local file.
- **New Discover page:** [Save and share a project](https://gismap.online/discover/save-share/) compares browser saves, `.gis` and `.gisx` files, share links, QR codes, PDFs and Smart map images: how to make and open each, what it carries and what it leaves out. It is linked from Discover, Learn, Demos and the embed guide.
- **New page:** [Why we built it this way](https://gismap.online/philosophy/) explains the ideas behind GISMap Online, from working in the browser to bringing the map to AI assistants. It is linked from Discover and the About page.
- **New page:** the [Trust Center](https://gismap.online/trust/) explains data retention, client-side processing, MCP server security, sign-in, service status, how to report a vulnerability privately, and what is open source. It is linked from English page footers, the About page and Support. `/.well-known/security.txt` points to the report form.
- **GISMap SI beta signup.** **Tools › Add a Server** now lists **GISMap SI (beta)**, which links to a new page, [/gismap-si/](https://gismap.online/gismap-si/), where people can leave an email address to hear about the beta. GISMap SI stores the address; this site keeps nothing. The privacy policy covers it.
- **New pages:** [privacy policy](https://gismap.online/privacy/), [terms of use](https://gismap.online/terms/) and [support](https://gismap.online/support/), for the app and the MCP server. They are linked from the footer of the English guide and example pages, and from the About page.
- Fixed: the Layers panel no longer says **Hidden at this zoom** for a layer that is drawn because its publisher's zoom limit is ignored, from a link or after **Show anyway**.
- **Dashboard Studio has a new look.** The top bar is one row again: bar charts and the toolbar shared a style name, which broke it into three.
  - One set of line icons replaces the emoji and symbols. The widget library is a compact grid in four groups, and templates show a picture of their layout.
  - The settings panel lists the dashboard's widgets, so you can select one there and see which still need setup.
  - Widgets have **Duplicate** and **Remove** buttons on hover. The column guides show only while you move or resize.
  - Panels open and close from the top bar. On narrow screens they start closed and open one at a time.
  - Numbers, filters, tables and the map's credits are readable in every skin and in dark.
  - In a mid-sized window one side panel shows at a time, so the canvas keeps its width. Widgets stack in one column only when the canvas itself is narrow, and **Set up this widget** opens the settings panel.
  - **Add data without leaving the dashboard.** The **Data** tab has the map's own **ArcGIS service**, **Geo URL**, **Local file** and **Try an example** menus, and its basemap list. The first data you add connects to every widget waiting for some; later layers offer **Use for the widgets without data**. Agents can call `dashboard.connectWaiting`.
  - Fixed: **Hide on phones** now hides the widget in the phone preview, and an empty filter strip no longer shows above the canvas.

- **Connect an AI client over MCP.** The [AI examples page](https://gismap.online/examples/ai/) now shows how to connect Claude, Claude Code, VS Code or Cursor to the GISMap Online MCP server at `https://mcp.gismap.online/mcp`, and what it can and cannot build.
  - An **MCP** label marks the ten plain-request examples the server can make. `scripts/check-mcp-coverage.mjs` compares the labels with the live server, weekly and by hand.
  - New worked example: [earthquakes in two turns](https://gismap.online/examples/ai/mcp-earthquakes/), with the real tool calls and links.
  - `llms.txt`, the agent guide and the agent skill (0.4.1) point to the server.
- **ArcGIS sign-in works with the default map engine.** Secured ArcGIS Online, ArcGIS Enterprise and standalone ArcGIS Server services now open under MapLibre, not just the ArcGIS engine.
  - A service that answers "token required" asks you to sign in once, then loads. A standalone ArcGIS Server shows its own sign-in dialog. A federated server or an ArcGIS Online hosted service signs in through its Portal connection.
  - The token goes in request bodies, and on map and image service tiles as each tile is requested. It stays in memory and is never saved with a project or a layer.
  - A federated Enterprise server now signs in through its owning Portal's OAuth instead of asking for a username and password. This applies to both engines.
  - **Full-page redirect** sign-in now finishes its code exchange when you come back to the app, whichever engine is drawing the map.
  - **Popup** sign-in loads the ArcGIS identity runtime when Add a Server opens, so the browser doesn't block the popup. If a browser still blocks it, a confirmation dialog asks for one more click.
  - The popup callback address is always the site root's `oauth-callback.html`, so it matches the registered redirect URI from any app path, including `/m/<id>`.
  - Sign-in errors are clearer: a cancelled sign-in, a blocked popup and a redirect URI mismatch each have their own message.
- **Dashboard Studio: Briefing, Tour and Bookmarks widgets.** A dashboard's map can now tell the project's story.
  - **Briefing** shows the map's briefing slide by slide: text, facts about the slide's feature, figures (worked out over the briefing's layer, or pinned figures with their date), lists, links and pictures. Each slide moves the map, selects its feature and selects the matching table row.
  - **Tour** plays the map's tour chapter by chapter, with Play, Back and Next. Each chapter brings its view, basemap and layer visibility.
  - **Bookmarks** lists the map's bookmarks; choosing one moves the map there. **Save view** adds a bookmark to the map itself, so it also shows in the Bookmarks panel and can go into a tour.
  - The widgets follow the project while the dashboard is open, and keep a copy, so an exported or imported dashboard still has its places. A dashboard opened in another project keeps its copy.
  - **Create from current map** adds them in a row under the map when the project has a briefing or a tour (Bookmarks always). New **Map Story** template: the map, briefing, tour, bookmarks and records together.
  - Exit to map puts the basemap and layer visibility back as they were, as well as the view.
  - Commands for agents driving the open studio: `dashboard.syncStory`, `dashboard.goToStop` and `dashboard.saveBookmark` (listed by `dashboard.describe`).
  - A dashboard imported from another project keeps its own places until you choose **Update from the map**.

- **Menus:** the dashboard commands (Dashboard Studio, Create dashboard, Open dashboard, Dashboard templates, Import dashboard) now sit together under **Tools › Dashboards** instead of the Project and Modes menus. **Modes › Instant Dashboard…** is now **Modes › Interface Skin…**, since it only changes the app's look (and the Skin basemap); it no longer shares a name with Dashboard Studio.

- **Dashboard Studio** (first phase). Tools › Dashboards (Create dashboard, Open dashboard, Dashboard templates, Import dashboard and Dashboard Studio) replaces the "Account · coming soon" Dashboard Builder. No account is needed.
  - **Start** blank, from the current map (the map, record count, sum and average, a filter, bar and line charts and the table for the first queryable layer), or from a template (Spatial Explorer, Spatial Analytics, Executive Intelligence). Templates ask for kinds of field, not field names; a widget with no suitable field says it needs setup instead of showing a number.
  - **Widgets:** map, metric, bar chart, line chart, attribute table (only visible rows are drawn), text (Markdown), image and category filter. Drag by the title bar, resize from the corner, or use arrow keys; Undo and Redo cover every edit.
  - **Linked:** clicking a bar or choosing a filter value filters every widget on that data and the map; a table row flies the map to its record; clicking a map feature selects its row. Active filters show as chips with Clear filters. Each widget notes its record count, source and filters, and marks partial, stale and failed data.
  - **Saved in this browser** (IndexedDB) as you work, with a dashboard library (open, duplicate, delete). **Export/Import** `.gisdashboard` files: validated on import, credentials never written, unknown widget types kept.
  - Desktop and phone layouts (the phone order follows desktop until you set your own), Preview mode, and GISMap, Light, Dark and High-contrast themes.
  - Every change goes through `dashboard.*` commands with input schemas and actionable errors, ready for agents. The studio's code (`js/dashboard/`) loads only when opened; large aggregations run in a worker.
  - One map widget per dashboard: it shows the live GISMap map and returns it, with its own filters, on Exit to map.

- **Language setting.** Display settings has a Language choice, with each language named in itself (English, Español). The interface switches at once, and the choice is kept for later visits. A `?lang=` in the address is removed when you choose, so it can't override the setting on the next load.
- Spanish now covers the Places, Bookmarks, Draw, Intelligence and Notes & Tasks panels: titles, buttons, empty states, the draw help, and the Intelligence location card (Zoom to location, Add a note, the report buttons). These are machine drafts that passed the automated checks. The Notes & Tasks count now says "1 item" rather than "1 items".
- **Zoom to location** on the Intelligence card hides once the map is already at street level and returns when you zoom back out. It is disabled while the map is flying there, and a flight cut short by touching the map no longer shows a "Could not zoom to this location: Aborted" message.
- The Intelligence location card has a **Zoom to location** button on its right side, on desktop and mobile. It flies the map to the inspected point at street level (zoom 16) and keeps the card open; panning the map yourself still clears it.
- Spanish (`?lang=es`) now covers the Project, Data, Map, Modes and Tools menus: every item, group heading and tooltip, in a new `menu` namespace. These are machine drafts too. The panel show/hide items under Modes › Panels, the engine hint and the engine, basemap and terrain choices are built by code and stay in English for now.
- Spanish (`?lang=es`) now covers the main workspace and Display settings: the header search and Discover link, the left workspace rail, the Layers / Notes & tasks / Explore tabs, the Layers panel (count, empty state, Basemap), Workspace layout, the save state, and every label, option and note in Display settings. These are machine drafts that passed the automated checks; no person has reviewed them yet.
  - Markup that code adds after the language loads is translated as it arrives, and code can ask for text with `t("ns:key", { defaultValue: "English" })`. Counts use plural forms (`1 capa`, `3 capas`).
  - New namespaces `workspace` and `settings` alongside `common`. A test now checks every English string paired with a key in `index.html` and `js/` against `locales/en`, and that every catalog entry is used.
  - "Map Insight" is now a protected term, kept as the product name in translations.
- Interface languages: the groundwork for translating GISMap Online.
  - **Trusted translations only.** Each translated string has a trust level (machine, checked, community, verified) in `locales/<locale>/_trust.json`, tied to the exact English it translates. Menus and general text show once they pass the automated checks; analysis, tools, errors and exports need a person's review. A string whose English has changed, or that hasn't earned its level, shows in English, marked `lang="en"`.
  - **Integrity.** `js/i18n/locale-manifest.js` records the SHA-256 of every pack. A pack that doesn't match is refused and the interface stays in English.
  - **No cost for English.** English stays in the page. i18next (vendored, MIT) and a language's packs load only when that language is chosen, with `?lang=` or a saved choice.
  - **Tagged so far:** the welcome panel and the navigation (menu bar, mobile tool strip, mobile workflow bar). The catalog is `locales/en/common.json`, and a test keeps it identical to `index.html`.
  - **Spanish draft.** A machine draft of those strings has passed the checks, so it shows with `?lang=es`. No person has reviewed it yet. There is no language picker yet.
  - **Tools:** `scripts/validate-locales.mjs` (runs in CI), `scripts/approve-translation.mjs` (records a review), `scripts/build-locale-manifest.mjs`, and a proposed GIS glossary with protected terms in `glossary/`.
  - **Map labels.** `js/engines/maplibre/map-labels.js` can show OpenFreeMap place names in the local language, the interface language, English, or both, using only names the tiles carry. It is not connected yet; the basemap keeps its own labels.
- Flow Map: draw flows on the map, and open data in the Flow Map from where it is.
  - **Draw on map…** closes the editor and lets you click an origin, click a destination and type a weight, with an optional category. Clicking near a place you already added reuses it, and Escape cancels only the click in progress.
  - A card over the map lists the flows and places, lets you rename places and remove flows, and sets the table name and unit. A preview of curved arrows, sized by weight, follows the map as you pan. This works on MapLibre and ArcGIS.
  - **Open in Flow Map** loads the drawing as a coordinates table, framed regionally. **Download CSV** saves it with names, coordinates, weights and categories, and the CSV reopens in the editor with its columns recognised. **Draw on map…** on a drawn table carries on drawing it.
  - **Shortcuts:** every queryable layer's card has a **Flow graphic** button that opens the editor on that layer. In **Add data from a link**, a CSV without coordinates that looks like a flow table now offers **Open in Flow Map**, which opens it there with its fields bound.
- Flow Map: make flows from your own data.
  - **Your own places.** Under **Places from**, choose any layer on the map, such as stores, depots, ports, stations or zones, and the field to match on. Each row's From and To are matched to that layer's places. Case, accents and punctuation are ignored, duplicate names are reported as ambiguous instead of guessed, and lines and polygons use the centre of their extent. ArcGIS results in Web Mercator are converted. The editor says how many places it read and how many it skipped. Choosing a layer switches to regional framing, and the PDF report and footer credit the layer and field.
  - **Country names.** The built-in countries now match English names and common aliases ("Brazil", "Côte d'Ivoire", "UK", "Türkiye") as well as ISO alpha-3 codes.
  - **Type or paste a table.** **Type or paste…** opens a From, To, Weight and Category grid, with a table name and unit. Rows pasted from Excel or Google Sheets fill the grid from the cell you paste into: a header row is dropped and thousands separators are removed. Enter moves down a row, and rows are checked before use. The table appears under "Your tables (this device)", and **Type or paste…** reopens it to edit while keeping the design.
- Flow Map: **Show on map** puts the editor's flows on the live map as 3D arcs, drawn with three.js inside MapLibre on the shared 3D layer. The data, colours, Top N, hidden categories and selection are the same as the graphic's.
  - **Arcs:** great-circle arcs rise with distance, and tube width is proportional to weight from zero, with a small visible floor for the thinnest flows. Pulses run from origin to destination. Destinations are filled discs, and places that only send are rings.
  - **Hand-off:** the editor closes and the map flies to fit the flows, tilted 50° so the height reads. The arcs grow out of their origins. A network is centred across its widest empty stretch of longitude, so a Pacific network stays in one piece and a world network is framed once. With reduced motion on, the arcs appear complete and still.
  - **Map card:** shows the legend and the largest flows; clicking one highlights its arc. **Edit graphic** reopens the editor on the same data and design, where **Update map** replaces the arcs. **Remove from map** clears them. The card can be collapsed.
  - **Limits:** this needs the MapLibre engine; the button explains this on ArcGIS and for names-only tables. The arcs belong to the session and are not saved with the project or share links.
  - **API:** the map controller gains `setThreeOverlay(id, build)` and `clearThreeOverlay(id)` under the `three-3d` capability, for any caller-built three.js overlay.
- **Data › Add data from a link…** One field for every remote source. Paste a link and GISMap works out what it is, says why, and uses the loader it already has for that type.
  - **Recognised from the link alone:** ArcGIS services and services directories, WMS, WFS, OGC API Features, GeoJSON, GeoParquet, vector tiles (XYZ or TileJSON), PMTiles, CSV files and Google Sheets. Links that look like ArcGIS are confirmed by asking the server (`?f=json`), which also lists a service's layers. The check sends no credentials, and a slow or superseded check is cancelled.
  - **Tidied links:** a missing `https://` is added, and `s3://`, GitHub file pages and Source Cooperative pages are rewritten to their direct addresses.
  - **Open as:** overrides the guess, and a card names any other types the link could be. Unrecognised links and raster XYZ tiles, which GISMap cannot add as a layer yet, wait for a choice.
  - **Where each type goes:** a FeatureServer opens its layer chooser, a directory opens the services browser, OGC API opens collection browsing, and PMTiles opens the archive inspector. A CSV without coordinates points to the Flow Map instead of failing.
  - The type-specific entries stay in the Data menu under **Specific service types**.
- Flow Map: four views of one flow table, drawn with D3. A switch above the preview chooses **Map**, **Sankey**, **Chord diagram** or **Matrix**. All four share the data, selection, notes, ranking, footer and every export (SVG, PNG and PDF report).
  - **Sankey** (d3-sankey). Bands are proportional to weight. In Automatic arrangement, multi-stage tables read as stages with shared nodes, and trade with reciprocal pairs puts origins left and destinations right. A cycle falls back to that layout and says so. Bands take category colours, or their source's colour when there are no categories.
  - **Chord diagram** (d3-chord, directed with arrow ribbons). Each place's arc is its outgoing plus incoming weight, and ribbons run both ways for two-way pairs, categories combined. It shows the 30 busiest places at most, and says when places are left out.
  - **Matrix** (d3-scale with d3-scale-chromatic). Origins are rows and destinations columns. Cell colour is weight from zero, YlOrBr in light and Magma in dark, with a ramp legend. Blank cells have no flow. It shows at most 25 origins and 25 destinations.
  - **Names only (no map)** is a third way to read endpoints, for tables such as energy source → sector with no locations. These tables open as a Sankey; the map view and **Zoom map to endpoints** are unavailable.
  - **Animate particles along the ribbons**: dots travel along the map's links, more and larger for bigger flows. Preview only: exports stay still frames. It is off when reduced motion is on.
  - Three new illustrative demos: **Global migration** (country codes; opens as a chord diagram), **Container shipping** (port coordinates and trade lanes; map with particles) and **Energy flows** (names only; staged Sankey).
  - D3 7.9.0 and d3-sankey 0.12.3 are now vendored in `js/vendor/` with their licences and load only when the editor opens, so D3 no longer comes from a CDN. The topojson-client library and the world-atlas boundaries still load from jsdelivr.

- Flow Map: more datasets and a full-window editor.
  - **Add a file…** reads a CSV, TSV, Excel (.xlsx), OpenDocument (.ods), JSON or GeoJSON table of flows on this device. No coordinates are needed: country codes are enough. **From a link…** reads a CSV or JSON link or a public Google Sheet.
  - Column types are inferred, with empty cells kept as missing and codes such as "004" kept as text. Fields are suggested for you to confirm, and the unit is still yours to enter. Tables are capped at 30 MB and 50,000 rows, with the cap disclosed as Partial coverage. Added tables are listed under "Your tables (this device)" for the session; they are not uploaded or saved with the project.
  - The Data list now groups your tables, map layers and the demos. Two new demos, both marked illustrative: Randstad commuting (coordinates, regional Mercator, rail and road) and trans-Pacific air passengers (coordinates, two years, antimeridian crossings). Tables take the All rows or Map extent scope.
  - On desktop the editor fills the window below the top bar, beside the icon rail, with the settings and the preview scrolling separately and the graphic sized to the window. Phones keep the bottom sheet. Enter in a text field no longer closes the editor.
  - The regional projection now pads by a share of the data's spread, so a city region fills the frame instead of shrinking to a dot.
- Trade Desk Instant Dashboard. A new editorial skin, the thirteenth: warm paper, ink-black type and coffee, cocoa and tea accents, with a hairline masthead rule over a cocoa stripe. It matches the Flow Map's editorial-light graphic. It has a dark rendering (espresso paper) and its own print colours for PDFs, and `trade-desk` is accepted wherever a skin is (map-v1 links, `create_instant_dashboard`).
- Flow report PDF. **Export PDF report** in the Flow Map editor writes a report in the active skin's print colours:
  - **Graphic.** The infographic on its own page, landscape or portrait to match its layout.
  - **Flows.** Every resolved flow, including those below Top N or in hidden categories, with origin, destination, category, weight, source rows, share of all valid weight and whether it is on the map.
  - **Excluded rows.** Every excluded row with its reason.
  - **Provenance and method.** A page giving source, scope and coverage, period, unit, bindings, counts, lookup and boundary credits, the notes and the validation and scale rules.
- Infographics: Flow Map. **Tools › Infographics › Flow Map** turns a table of origins, destinations and weights into an annotated, publication-ready map with directional ribbons, a ranking, a legend and source notes, and exports it as SVG or PNG. It is the first step of the infographics spec (editor and export); saving to the project, Briefs, share links and Ranked Geography follow.
  - **Data.** A loaded, queryable layer (All records, Current filters or Map extent) or a bundled, clearly labelled illustrative beverage-trade demo. Endpoints come from ISO alpha-3 codes resolved against a versioned country-point lookup, or from WGS84 coordinate fields. Field bindings are suggested by name and type; the unit is always entered by the author.
  - **Validation.** Unmatched or ambiguous IDs, invalid coordinates, missing, non-numeric, negative and zero weights, and same-place flows are left out of the ribbons and listed in a Diagnostics table. Zeros, missing weights and excluded rows are counted separately. Data with several periods asks for one period or an explicit sum across periods.
  - **Map.** Duplicate pairs sum within a category and reverse pairs stay separate and side by side. Great-circle links are split at the antimeridian, with the arrowhead on the destination segment. Ribbon width uses a zero-based linear scale that stays fixed when categories are toggled. The map shows the top 30 flows by default, at most 100, and the footer gives the shown count, the resolved count and the share of valid weight. It uses Equal Earth for the world or fitted Mercator for regions, in Wide, Square or Portrait layouts with editorial light and dark themes.
  - **Use.** Select a flow from its ribbon or from the keyboard-accessible flows table to see its details. **Zoom map to endpoints** takes the narrow way across the Pacific. You can add up to three notes, each anchored by flow key, and play an optional reveal that respects reduced motion. SVG and PNG exports come from the same SVG as the preview. d3-geo and the Natural Earth boundaries (world-atlas) load only when the tool opens.
- Georeferenced map PDFs (GeoPDF). PDFs with a map now say where on earth the map is, so GDAL, QGIS, ArcGIS, Avenza Maps and Acrobat's geospatial tools open them in place, read coordinates and measure. Each map frame gets an ISO 32000 geospatial viewport in Web Mercator (EPSG:3857), the projection the map is drawn in, covering only the map, not the title, legend or frame around it.
  - **Where.** Every Print Editor template, one page or one page per bookmark, and `gisMapOnline.print.exportPdf`; the **Map PDF** in Share; and the map page of a Location Intelligence Report.
  - **When.** Only a flat, north-up view is georeferenced: a tilted or rotated map's pixels do not line up with a grid, so those PDFs stay plain, as before.
  - **API.** `PdfDocument.georeference(rect, extent)`, a `geo` extent on `addImageAt`, and `geoViewport` / `geoExtent` in `pdf-document.js`. `brandedMapImage` assets carry a `mapBox`, and `renderTemplate` returns the map frame and its extent as `geo`. Georeferenced files are PDF 1.7 with Adobe's extension level 3; others are unchanged.
- Bump changed module cache versions to 0.82.0-geopdf.
- Location Intelligence Reports in fixed sections. A report is now always: Summary, Location, What the map data shows, Inferences from the layers together, Geographic context, Limitations, Suggested next steps, Sources and Map.
  - **Who writes what.** The app writes the location (with census tract and postal code from the geocoder), the attributes of every feature at the place, the sources (every layer on the map, noting hidden and browser-made ones) and the map page. An AI or agent writes the summary, inferences (each with its basis layers and a high, medium or low confidence), geographic context and next steps. Limitations come from both; the app adds caveats such as nothing found at the place or a layer held only in part.
  - **Intelligence buttons.** **Write report with AI** has the configured AI write those sections with a report prompt that keeps map evidence and general knowledge apart and explains, for example, that a density of dots is not a count of people. **Download report** on an AI answer now reads its headings into the sections and drops closing chat offers ("Would you like me to…").
  - **Features at the place.** In a tilted 3D view only features that contain the place are reported, not tall neighbours covering the click.
  - **Full-page map.** The map has a landscape page of its own, edge to edge, with its title and links in a strip below (`PdfDocument.newPage` now takes a page size and `header: false`).
  - **Links back to the map.** The map page and the link under the title open the whole map with its layers; a map opened from a map link with browser-made layers (hexagons, dots) links back to that link.
  - **PDF text.** Degrees, approximations, arrows, accented letters and similar symbols now print as text instead of "?", and emoji are dropped.
- Location reports for agents.
  - Map links take `"report": { "type": "location", "at": [lon, lat], "sections": { … } }`: the link opens the map, inspects the place and offers **Download this report** in Intelligence, with the agent's sections and the live data at the place.
  - In a running page, `gisMapOnline.reports` has `sections()`, `prompt()`, `validate()` and `location({ at, report, ai, download })`, which returns the PDF file and its links.
  - New **location-report** agent recipe with a rendered example (the Ventura hexagons with a report on central Oxnard, also a Discover > Examples card), a "Write a location report" section in the AI agents guide, a skill reference (`references/location-report.md`), and entries in llms.txt, the skill's recipe table, map-spec docs, the map-v1 schema and `/api/capabilities.json`. The skill is now 0.4.0.
- Bump changed module cache versions to 0.81.4-report.
- Earthquakes in Cinematic mode. A new **Earthquake glow** effect (`quake`, now what Auto picks for earthquake layers) lights each observed quake where it struck: a constant-size epicentre dot so every quake stays visible when zoomed out, and, for each new quake and the strongest of the rest, a glow laid on the ground that follows the terrain. The glow is a grid of points around the epicentre, each at its own terrain height, so on a tilted 3D map it lies on ridges and valleys instead of floating. Its radius follows magnitude on a display scale (about 2.5 km at M5, ×√10 per magnitude, so M7 ≈ 25 km); it is not a shaking or damage footprint, and the effect's note says so. A new quake flares white-hot and sends one shock front across the ground, then settles into a warm glow, brighter for larger magnitudes. The number of ground glows per step is capped by Detail (24 Eco, 48 Balanced, 96 Cinematic).
- A chart on the Cinematic timeline. The map timeline now has a bar chart of the lead track over time: for a magnitude field, **energy released** per year, month, day or hour (log10 E = 1.5 M + 4.8, so one great quake towers over hundreds of small ones), otherwise the record count. Bars up to the playhead are lit, a running "740 earthquakes so far" sits beside it, and clicking the chart goes to that date. **Timeline chart** under Playback & map appearance switches it between Auto, Energy released, Largest value, Record count and Off; the choice saves with the scene (`cinematic.chart.stat`, optional `cinematic.chart.field`). Exported movies and posters draw the same chart along the bottom of each frame, with the caption moved above it; a Clip can leave it out with `composition.chart: false`.
- Bump changed module cache versions to 0.79.0-quakes.
- Loading progress for map links and examples. A strip over the map lists what the link is building, one stage per layer and analysis step, with real counts: "Census blocks 6,000 / 23,062 · about 40 s left → Dots → Hexagons". Each stage ticks off with what it made ("42,232 dots", "1,408 hexagons"). The strip appears only if loading takes more than about half a second, then fades out. Counts come from MapLibre as each page of an ArcGIS layer arrives (the engine now publishes `layer:progress`), and the time estimate is measured from the first page so a slow first response does not inflate it. Other layers tick off when they finish. A link whose analysis ends in hexagons (a hexbin of a layer, or random points then hexbin) draws preview hexagons from the pages received so far, using the step's own options and seed, until the real layer replaces them. A link with its own camera now opens at that view before its layers load.
- Agent docs for hexagon maps. Two new agent recipes, **hexagon-binning** and **dot-density** (pages under /agent-recipes/, JSON under /api/agent-recipes/), each with a rendered Ventura County example. They're listed in llms.txt and the skill's recipe table, and the skill reference has both recipes. The map-spec reference has a new Analysis steps section, and the skill's Spatial analysis notes now give the current limits, chaining and `"area": "view"`. `/api/capabilities.json` now publishes the `analysis` namespace (`operations`, `run`). The skill is now 0.3.3.
- Analysis steps in map links can chain: `"input": {"step": 0}` uses the layer an earlier step made, and `"visible": false` adds a step's result hidden. Discover > Examples has a new **Ventura County population in hexagons** map: census blocks become one random point per 20 people, binned into 3D H3 cells, all in the browser when the link opens.
- The hexagon example has a seven-step tutorial (**Open with a tutorial** on its Discover card, or `?tutorial=hex-population` on its link) that walks from the census blocks to the dots to the hexagons, then the legend and the 3D view. The **Example loaded** tutorial card in the Layers panel now has a close button.
- Big layers in Hexagon binning and Random points. Both now have a **Features** choice: the whole layer, or **In the current map view**, which reads only the features in view (`"area": "view"` in links and the API). On MapLibre, where the app holds only the first 50,000 features of a big ArcGIS layer, a view query asks the service for the features in that view, so a county of census blocks works even when the state has 500,000. Random points read up to 50,000 polygons (from 20,000). A result that did not read everything now starts with what it used, such as "Incomplete: used the first 20,000 of 519,723 features", says how to cover the rest, and has "(incomplete)" in its layer name. Analysis also keeps reading when a service sends smaller pages than asked for.
- Hexagon binning. Tools > Spatial Analysis > **Hexagon binning** (the `hexbin` operation) now summarises points in H3 cells (the default; resolution 0 to 15) or in a Turf hexagon grid of a chosen side. Statistics are point count, density per km² of each cell's own area, and the sum, mean, min or max of a numeric field; blank and non-numeric values are skipped and counted, and a cell without numbers gets null, not zero. Empty cells can be kept, a polygon layer can limit the bins to a study area (whole cells, never clipped), and the result is coloured by the statistic and optionally raised in 3D. Binning reads up to 100,000 features of a layer, and every cell records `complete: false` when the layer had more. Links that give `hexbin` only `cellKm` keep their Turf grid. Runs in the browser with h3-js 4.5.0, vendored under `js/vendor/`. Point layers also get **Hexagon map** under More layer tools, which opens the tool with that layer chosen.
- Random points from a value. Spatial Analysis > **Random points from a value** (the `random-points` operation) places one random point per amount of a polygon field, such as one per 100 people, inside each polygon: a dot-density layer that Hexagon binning can summarise again. Leaving the amount blank picks one that makes about 10,000 points (100,000 at most). Points are spread evenly by area, fractions become a point with that probability so totals stay unbiased, and the generator is seeded so a map link redraws the same points. Each point records `polygon_index` and `represents`. Polygon layers with a numeric field get **Random points** under More layer tools, with a population field chosen when there is one.
- Map Notes can go to GISMap SI's bots. While signed in to GISMap SI with the new **notes** permission, each data Map Note in **Notes & tasks** has **Send to SI bots**. Only that note is sent, only when pressed. SI's notes agent (RATATOSKR) turns it into a proposal: refresh the layer (HUGINN), edit the feature, or answer a question (MUNINN). A person approves it in SI before anything changes. The note then shows SI's status (waiting for approval, in progress, done, answered or declined) and any reply, checked every 30 seconds while the tab is open. The note is sent to the open SI map's workspace, or to the person's only workspace; if they have several, they are asked which. Which workspace each note went to is kept in this browser (no tokens and no note text). A connection made before this needs **Reconnect to GISMap SI** to get the permission.
- Bump changed module cache versions to 0.73.0-si-notes.
- Maps saved in GISMap SI. **Sign in to GISMap SI** opens SI's connect page in a popup and keeps the one connection token for the tab in memory and sessionStorage only (never localStorage, a project file, a share link, a Smart Map Image or a URL). `/m/<id>` opens a saved map or Brief from `https://online-api.gismap.si/api/v1` (read-only unless SI says `canEdit`); **Save** creates it with `POST /maps` and saves later versions with `PUT` and `If-Match`, showing SI's warnings, plan limits, version conflicts and validation issues. **Project › Save to GISMap SI** saves the current map there. A share link `/m/<id>?p=<publication>` opens the viewer, read without the token. `_redirects` serves `/m/*` from the app, and those pages are `noindex`.
- AI Map with GISMap SI. `/m/<id>?app=ai-map` opens the AI Map layout and gives the assistant the map's SI context, marked as reference data and not instructions, with a short publishing playbook. While signed in, the assistant has `si_find_datasets`, `si_dataset_context`, `si_add_dataset`, `si_publish_preview` (opens the Publish panel; no tool publishes) and `si_verify`.
- A **Publish** panel (**Project › Publish with GISMap SI…**) shows who can open the link, live or pinned data, the layers and the figures; **Publish** saves and publishes that version, **Republish to this link** moves a live publication on, and SI's verification report is shown check by check. Brief `stat` blocks can carry a pinned figure (`pinned: { value, computedAt }`), shown "as of" its date instead of recomputed; changing the statistic drops it. A viewer whose publication's sources changed is told so.
- Experimental docs for publishing from GISMap SI: an agent recipe (`si-publishing`, in /agent-recipes/, the recipe catalog JSON, llms.txt and the agent skill) and a Discover walkthrough for people at /discover/ai/publish-with-gismap-si/. Both say it needs GISMap SI alpha access, and that the person, not the agent, signs in and presses Publish.
- Bump changed module cache versions to 0.72.0-si-maps.
- Prototype: a **terraced surface** 3D chart (`spatialChart.mode: "terraced-surface"`, MapLibre engine). A polygon layer's numeric field is smoothed into a continuous surface and stacked as nested terraces, like a layer cake: low values sink into basins and islands, high values rise into ridges. Each polygon spreads its value over the ground it covers, weighted by a field such as population (`surface.weightField`) or else by area; a Gaussian kernel smooths it (`surface.bandwidthKm`, default about the spacing between polygons); and the terraces are cut at equal-area breaks (`surface.classes`, default 7) or at the given `groups`, with rounded edges (`surface.smoothing`). Breaks picked when the surface is built are kept on the chart, so saved maps and share links redraw the same terraces. The legend lists each terrace's range and says the surface is smoothed, not the source boundaries. Built on the device with the vendored Turf bundle; the ArcGIS engine reports it as unsupported. Not yet in the Style panel.
- A `?layer=` link to an ArcGIS services directory or folder (such as `https://services7.arcgis.com/…/arcgis/rest/services` or `…/rest/services/SomeFolder`) opens the service-directory picker instead of failing with `LAYER_LOAD_FAILED`: browse its folders and add its FeatureServer, MapServer and ImageServer services. The link's `title=` heads the picker; a link naming several servers lists them in one picker, and the link's other layers that failed are listed at its top. A layer that fails to load, including a server that blocks other sites, now has an **Open the server ↗** link in the issues dialog (`link` on the issue).
- Below-ground layers and an underground view. A layer can be drawn under the local ground (Style layer › **Below**, or Advanced style › **Below ground**): lines as pipes, cables or tunnels, points as wells, shafts or manholes hanging from the ground, and polygons as rock units, aquifers or basements between a top and a base. Depth, thickness and diameter come from a fixed value or a numeric field in metres, feet, inches, centimetres or millimetres, with an optional depth exaggeration; features keep the layer's style colours (category and class colours included) or take one colour. **Map › Underground view** fades the ground (with a **Ground showing** slider) and hides 3D buildings, so what lies below shows through; the layer's flat drawing stays as a faint trace on the surface. Depth follows the terrain. On MapLibre the shapes are drawn with three.js over the terrain; on ArcGIS with SceneView 3D symbols, a see-through ground and a camera that can go underground. Saved with projects, share links (`z` per layer, `U` for the view) and map specs (`layers[].subsurface`, top-level `underground`), and available to agents through `gisMapOnline.layers.update(id, { subsurface })`.
- Bump module cache versions to 0.71.0-subsurface.
- Cinematic mode can play a text field in order, as a **Sequence** (Animate by → *A text field, in order*): one value per step, either as stacked in the layer's 3D chart or A to Z. A layer stacked as a 3D chart, such as Arizona rock by age, is offered **Strata: build up by AGE_MAX, in stacked order**, which drops each age onto the stack, oldest first. The timeline, Go to and Play from/to show each step's name; long names such as geologic ages show their last parts on the map timeline.
- A Cinematic number sweep can name its steps from a text field on the same rows (**Label steps with**), for example stepping through ages in millions of years while showing the age's name. Saved scenes and Clips keep the order (`temporal.order`, `temporal.values`) and the label field (`temporal.labelField`).
- Legend rows pick features out on the map (MapLibre engine). Pointing at or tabbing to a 3D strata group dims every other group's slabs; clicking pins it, and clicking again or pressing Escape lets go. Rows of a unique-value or class-breaks style do the same for their features. Rows are toggle buttons with `aria-pressed`. On the ArcGIS engine the Legend is Esri's own widget and its rows are not clickable yet.
- New 3D strata example, Arizona rock by age: every unit on Arizona's state geologic map (USGS State Geologic Map Compilation) stacked by its oldest possible age, Proterozoic at the bottom and Holocene on top, coloured by geologic period. It opens over the Grand Canyon, is explained on the [3D strata](https://gismap.online/discover/examples/3d-strata/#geology) page and has a card on the Discover examples page.
- 3D strata charts can keep their groups in the order given: `order: "listed"` on a `spatialChart` stacks `groups` as listed, first at the bottom, for values that do not sort, such as geologic ages. The Style panel and Cartography Lab keep a listed order when the chart is re-applied on the same field, and **Reverse stacking order** (or **As listed, reversed**) flips it, last listed group at the bottom.
- On MapLibre, map and image services show their published legend in the Legend panel (from the service's `legend` endpoint) instead of "Legend unavailable".
- The tutorial for a map or image service example no longer points at Table or feature selection, which a picture layer does not have: it explains the picture, opens the Legend and shows opacity and Share.
- New forestry example, [Forest insect and disease risk](https://gismap.online/examples/forest-insect-disease-risk/): the USDA Forest Service 2024 National Insect and Disease Risk Map, showing the share of tree basal area projected to die from insects and diseases from 2024 to 2038. It is in the catalog and has a card on the Discover examples page.
- Fixed: on the MapLibre engine, a MapServer raster or group sublayer added by URL (such as `.../MapServer/3`) asked the current site for its tiles instead of the service, so it never drew.
- Project → Copy share link copies the full `#map=` link, the same one Share map makes: layers with their styles, filters and 3D charts, the view, basemap, skin, engine and ground. Map links now also carry the engine and ground.
- Adding an example from Popular data services opens it the same way as its `?example=` link, with its filter, 3D chart, basemap and camera. On MapLibre, layers added while a basemap is still swapping in wait for it instead of failing with "Style is not done loading".
- On MapLibre, changing the basemap with 3D ground on no longer makes MapLibre rebuild the whole style, which could log a shader error mid-swap. The terrain carries over to the new basemap.
- New Discover page, [3D strata](https://gismap.online/discover/examples/3d-strata/): how strata maps work and what they suit, such as glaciers, floods, shifting borders, census boundaries and real geologic layers, with a button to the California fires example. The California fires card on the examples page now opens this page.
- Stacked 3D chart slabs can be recoloured: **Slab colours** in the Style panel's 3D visualization picks a palette (with reverse) or a colour per group. Colours are kept per group value (`spatialChart.color.colors`), so they stay with a decade when the stacking order is reversed, and the legend, ArcGIS rendering and Cinematic Strata playback use them.
- Cinematic's **Auto** effect plays a layer that has a stacked 3D chart as a Strata build-up instead of a themed effect such as Fire, which drew glowing outlines on the ground under the stack. The flat layer outlines under a 3D chart or Strata stack are also off by default now; **Show outlines on the ground** (`groundOutlines: true`) in the Style panel or Cartography Lab brings them back.
- Stacked 3D charts can reverse their order: **Reverse stacking order** in the Style panel's 3D visualization (or `order: "descending"` on a `spatialChart`) puts the highest group at the bottom, such as the newest decade of fires, and the slab colours, legend and Cinematic Strata playback follow. A year height field reads as 2025, not 2,025, in the legend.
- The Cinematic map timeline follows the Instant Dashboard skin: its font, heading, corners, border, shadow and accent colour now match the rest of the skin.
- The Cinematic timeline shows a year field as a year (1989), not a grouped number with its field name ("YEAR_ 1,989").
- California Historic Fire Perimeters is a plain data source in Popular data services (`?example=california-fire-perimeters`), and the 3D strata view of it, fires stacked by decade, is a map link on the [Discover examples page](https://gismap.online/discover/examples/). The two PM2.5 3D column examples are gone; the PM2.5 data entry stays.
- The Source panel shows a publisher's description as readable text. HTML descriptions, including ones stored entity-escaped such as CAL FIRE's, no longer show their markup.
- The product name now reads GISMap Online everywhere people, search engines and agents see it, including PDF and QR wordmarks and PDF metadata. Renamed installations keep their own name.
- Attribute table stripes, hover states, the insights overlay and connection panels now derive from each skin's colours, so text stays readable in every skin and theme. A contract test blocks hard-coded surfaces and low-contrast skins.
- Map links (map-v1) can open linked chart panels: a top-level `charts` list names each chart's type, fields, layer (by position or URL), style and placement, and opening the link adds them beside the map without changing the sidebar. `mapSpec.fromCurrent()` writes open chart panels back into `charts`. New worked example: [wildfires by state](https://gismap.online/examples/ai/wildfires-by-state-chart/).
- Cinematic mode has a **Strata timeline** effect: each step's polygons drop onto the top of a 3D stack, earliest at the bottom. A layer styled as a stacked 3D chart (for example Temporal strata) keeps its slots, colours and thickness; otherwise each playback step gets a slot. Choosing it turns on Build up.
- Cinematic mode no longer shows every record for a moment after it starts, before the first step.
- Rise, Reveal, Strata timeline and settled Cinematic edges now survive a basemap or skin change instead of disappearing until the next step.
- Added the `si-console` embed for the GISMap SI Query Console: results, query geometry, selection and map gestures over a versioned message channel pinned to GISMap SI origins.

## 0.54.0

- `gisMapOnline.print` gives agents the Print Editor: templates, options, previews, PDFs and branded Smart Images. Exports return files and fail rather than render a blank or partial map.
- `smartImages.createCurrent` now renders through the Print Editor. Smart Images record who rendered them, and importing one without that record shows a notice.
- `gisMapOnline.project.exportFile` and `exportPackage` return `.gis` and `.gisx` files. `briefing.exportProject` replaces `briefing.exportGmo`, which stays as a deprecated alias. Legacy `.gmo` and `.gmop` files still import.
- A browser without WebGL now reports `WEBGL_UNAVAILABLE` at startup.

## [Unreleased]

### Spatial analysis

- Add Tools > Spatial Analysis on both engines: measure, buffer, dissolve, hull, Voronoi, clusters, hexagons, nearest, select, join, count, clip and erase. Layers or shapes drawn on the map can be inputs, and results are added as layers. Agents can use `gisMapOnline.analysis`, the assistant's `spatial_analysis` tool, or `analysis` steps in a map spec.

### Spreadsheets

- Add CSV, TSV, XLSX, XLSM, ODS and public Google Sheets as point layers. X/Y, Long/Lat, Longitude/Latitude and other column names are recognized, and a dialog asks for the columns when they are not.

### Agent discovery

- Rewrite the agent skill (0.2.0) with a fastest path, a no-tools path and one reporting rule. Generate contract enums from the app's constants and check them, links and worked examples in CI.
- Add a "Made with" credit on embeds and shared links, the `via` link parameter, 15 prompt examples and JSON-LD. Use the name GISMap Online throughout.
- Fix `?tourOnly=1` tours opening with a zero-width map on desktop.

### Embedding

- `?layer=…&embed=1` now opens the chrome-free embedded map, as embedded `#map` links do. Embedded maps no longer show the mobile tool strip, and desktop-width embeds no longer render the map zero pixels wide. GISMap SI uses it to show a dataset inside its Dataset Studio. The map sends `{type: "gismap.ready"}` only to gismap.si parent pages.
- Add the Dataset Studio private-preview embed. `?embed=1&embedKind=si-preview` opens the same read-only, compact GISMap Online viewer and accepts a bounded GeoJSON snapshot only from its trusted GISMap SI parent. The snapshot never appears in a URL or creates a public service.

### Cartography Lab

- Add Tools › Cartography Lab: one panel that combines a layer's colour (single, categories, classes, size, heat map), 3D height (the four spatial chart modes) and a filter, with a live preview, on the MapLibre and ArcGIS engines.
- Save the combinations as reusable layer styles (`schemas/layer-style-v1.schema.json`): kept with the project and in the browser's style library, downloaded and imported as `.gismap-style.json` files.
- Make an interactive map link, briefing slides (title, flat map, 3D) or a tour of the top features from a style; add `gisMapOnline.layerStyles` for agents. Vector tile export is planned.
- Draw 3D spatial charts on the ArcGIS SceneView engine (extrude symbols, a meters size variable for height and `Decode()` base heights).

### three.js 3D layers

- Add `pointcloud` (LAS 1.0–1.4, LAZ via laz-perf, XYZ) and `model` (glTF/GLB, OBJ, PLY) layers on the MapLibre engine, drawn by a shared three.js custom layer. Point clouds reproject from the file's CRS (GeoTIFF keys or WKT; proj4, epsg.io for unknown codes), convert foot units, colour by RGB, ASPRS class, elevation or intensity, and filter classes for wires, towers and vegetation. Models are placed by anchor or from projected CAD coordinates.
- Portable `scene3d` options in map-v1, share links and projects; local LiDAR and CAD files from Add data; a 3D legend; zoom-to-layer lifts the camera onto the terrain.
- Add the GISMap animation clock and a point-cloud reveal effect as the first piece of the animation engine.
- Add the `lidar-and-3d-models` agent recipe and the 3D data skill reference.

### Agent recipes


- Publish the canonical agent recipes as `agent-recipe-v1` JSON (`/api/agent-recipes/`) and one page each (`/agent-recipes/`), linked from llms.txt, the skill, the agent guide, examples, capabilities and the manifest. Each example records what was actually checked.
- Document the standalone `tour-share.js` and `field-task-share.js` encoders so agents can create tour and field-task links without the app; add San Francisco tour, park inspection, California grape (2D and 3D) and Halloween colleges examples and six regression scenarios.
- Warn when a map spec asks for imagery that the engine replaces with a street map (satellite on MapLibre), and fix an exception when a map spec opens the MapLibre legend.
- Fix timeline frames for date-only values stored at UTC midnight (now a preview warning), reject spatial charts with more than 40 groups instead of dropping them, and cap magnitude slabs at their slot.
- The documentation smoke test now reports which crawler user agents the edge blocks.

### 3D spatial charts and Briefs

- Add MapLibre polygon charts for attribute extrusion, temporal strata, source-footprint stacks and exploded timelines, with explicit virtual-Z legends and portable `spatialChart` state in projects, map specs and share links.
- Add a five-scene 3D Spatial Chart Brief template—Overview, Magnitude, History, Accumulation and Conclusion—to the Brief authoring panel and experimental `briefing.generateTemplate` API.
- Add the `spatial-3d-chart` agent recipe and skill guidance. The first renderer is deliberately fast display: it preserves source footprints and does not claim exact overlap partitioning, unique affected area or analytical spatial columns.

### Briefing v2 (in development)

- Preserve more briefing state in full links, await shared layer readiness, and report unsupported styles instead of silently using a fallback. See `docs/briefing-v2-status.md` for known gaps.

### Tour and field-task navigation

- Link tour chapters and field-task locations to Google Maps using their existing coordinates.
- Make the tour control offer an exit to the GISMap workspace and keep its actions clear of the mobile control bar.

### Identity and version alignment

- Name the application GISMap Online: Free Geospatial Application in browser and social metadata, and describe its MapLibre and ArcGIS engines accurately in About this build.
- Align the current code's application and client API version at 0.52.9; project and interchange schema versions remain independent.

### 3D buildings on MapLibre

- Every MapLibre basemap now shows 3D buildings from zoom 14 (MapLibre zoom 13), extruded from OpenStreetMap building heights (as in MapLibre's 3D buildings example), under the labels; tilt the map to see them.
- On the Skin basemap the buildings take the skin's building colour, and recolour when you change skins.
- **Map → 3D buildings** turns them on or off on MapLibre (on unless you turn it off; remembered in this browser). The Map assistant's guide knows it.

### The Map assistant explains your data

- New `describe_layer` tool: a layer's service description, summary, credits, licence, tags, last edit date, feature count and time field, and its schema — every field with its type, alias, description and coded values — read from the ArcGIS layer, its service and its portal item.
- New `summarize_field` tool: a field's values computed by the service over all features — minimum, maximum, mean and spread for numbers and dates; the most common values with counts (and coded names) for text — so the assistant can interpret what a field holds.
- The assistant now answers questions about the data by reading it, and adds, changes or removes layers only when asked.

### The Map assistant knows the app

- The assistant has a built-in guide to GIS Map Online's menus, panels and settings (`js/app-guide.js`): its instructions list the menus, and a new `app_help` tool answers "where is…" and "how do I…" questions with the exact menu path.
- New `get_display_settings` and `change_display_setting` tools let the assistant read and change the Layout & display settings for you, such as switching the selection style to *Outline only*, the feedback colour or dark mode.
- A test checks that every menu item the guide names exists in the app.
- More assistant tools: `set_mode` (briefing, tours, field tasks, standard map), `set_skin` (every interface skin, also listed in the guide), `save_project`, `open_share_menu` (Share & export), and `download` (Map PDF, Smart map image, .gmo project file or .gmop package).

### Place search and addresses on MapLibre

- Place search and map-click addresses now work on the MapLibre engine, with open geocoders called straight from the browser: the US Census Geocoder for US street addresses, and Nominatim (OpenStreetMap) for everywhere else.
- In the US, a clicked point's details also list its state, county, census tract and block (with FIPS / GEOID codes).
- Nominatim's public server allows one request a second and no search-as-you-type, so on MapLibre place search runs when you press Enter instead of suggesting places while you type.

### Faster ArcGIS layers on MapLibre

- Large feature layers (for example WFIGS fire perimeters, 42,000+ polygons) draw within a few seconds: simplified overview geometry in 2000-feature pages, ten requests at a time, drawn as pages arrive.
- Polygons and lines appear first as coarse sketches (outlines generalized to about 2 km, only the fields the style reads) in about 2.5 seconds, then are replaced by the overview outlines page by page.
- Polygons and lines are refetched at full detail for the area in view as you zoom in.

### Selection highlight on MapLibre, filled or outline

- The feature selected in Map Insight, a briefing slide or the Explorer is now highlighted on the MapLibre engine too, above the data and kept across basemap changes.
- **Layout & display → Selection style**: *Filled polygon with outline* (as before) or *Outline only*, in the feedback colour, on both engines.

### MapLibre 3D terrain

- **MapLibre now draws real 3D terrain.** Its existing Terrain surface setting adds a key-free raster DEM from Mapterhorn, subtle hillshade and sky, with pitch up to 85°. Vector and ArcGIS feature layers stay draped on the terrain, and Smart image and briefing PDF captures include the same relief.
- Terrain is independent of the basemap and survives OpenFreeMap and skin-basemap changes. Projects keep `world-elevation`, `world-topobathymetry` or `flat`; the MapLibre menu makes clear that its open DEM covers land elevation rather than bathymetry, and Flat ground removes the DEM, hillshade and sky.
- MapLibre now advertises the shared `view-3d` and `ground` capabilities and is labelled **MapLibre — open 3D maps (preview)**. It still supports ordinary overhead maps at zero pitch.

### ArcGIS services on the MapLibre engine, and engine switching that holds

- **ArcGIS data works on MapLibre.** Feature layers (FeatureServer and MapServer layers that hold features) are fetched as GeoJSON in pages and keep their service's fields, field types, coded values, display field and **object IDs**, so tables, filters, briefings, slide features and field tasks refer to the same features as on ArcGIS. Layers bigger than 50,000 features are fetched already filtered (and fetched again when the filter changes). Map image services (cached tiles or drawn on request), image services and WMS draw as images; areas without data stay transparent, and WMS respects the server's layer limit and any `LAYERS=` in the link.
- **Styles carry over.** A layer's own service style, and GIS Map styles (choropleth, graduated symbols, categories, single colour, and ArcGIS renderer JSON from links and projects), are translated into MapLibre expressions (`js/engines/maplibre/arcgis-renderer.js`); codes such as -1 draw as "No data". Style suggestions, automatic classes and sentinel detection work as on ArcGIS. Heat maps still need the ArcGIS engine.
- **Spatial relationships are answered by the service** for ArcGIS layers (briefing slide layers such as "ballparks inside this state", surroundings counts), as on ArcGIS. Publisher scale ranges apply, with **Show anyway**.
- Polygons whose islands a service packs into one ring list draw correctly (islands as parts, lakes as holes), and layers spread over half the world zoom to their dense core, as on ArcGIS.
- **Choosing an engine switches at once** (no confirmation prompt that a browser could silence), and the reopened address names the engine, so the choice holds. MapLibre is no longer labelled 2D; with terrain enabled it is labelled "open 3D maps (preview)". A layer that fails to draw reports once every few seconds instead of once per tile.
- Still ArcGIS-only: WFS and KML, KMZ and shapefile files, measurement and the other widgets, place search, secured services, and terrain bathymetry.

### Clearer menus, and choosing an engine and its basemaps

- **Workflows is now Modes** (Briefing, Tours, Field tasks, Standard map), which fits the menu bar.
- **Every dropdown fits the side panel.** Menus open across the panel's width under the menu bar instead of under their button, so Map, Modes and Tools no longer run off the panel's edge.
- **Map** is about the map itself: **Map engine** (ArcGIS 3D globe or MapLibre open 3D preview), **Basemap**, **Terrain surface** (with engine-specific choices) and the Bookmarks and Draw panels.
- **Tools** holds the Map assistant and the **map tools**: Legend, Measurement, Elevation profile, Compass and the 3D basemap gallery (greyed out, with a note, when the MapLibre engine is drawing). **Project** gains the settings: Layout & display, ArcGIS connections, Configure AI, Load custom JavaScript tool and About this build.
- **The basemap list belongs to the engine.** ArcGIS lists its 3D, 2D and imagery basemaps; MapLibre lists the OpenFreeMap styles (Liberty, Bright, Positron, Dark); both offer Skin. The list shows the basemap actually on screen: a "3D Topographic" link opened with MapLibre shows Liberty. One catalog (`js/basemap-catalog.js`) gives each basemap its engine and its nearest match on the other, used by both engines, links (`basemap=open-positron` …), the map-v1 schema and the API docs.
- **Switching engines keeps the view and basemap**, also for a map without layers (it reopens with `basemap`, `center` and `scale`).

### Skin basemap: the map in the colours of the interface (phase 1)

- **A new basemap, "Skin — follows the look"** (basemap menu, Display settings, tours, and `basemap=skin` in links and map specs). With the MapLibre engine it is the open Positron style redrawn in the active skin's own colours: land in its paper, water and parks in its muted tone, roads, boundaries and labels from its ink and line colours, points of interest and road shields hidden so the data stands out. Highway gives the white, grey-water technical map that inspired it (with uppercase labels); Midnight, Velvet Orbit and Violet Circuit give dark maps; Pacific ’94 and Copperplate their teal and sepia papers. Changing the skin, or light and dark mode, redraws it at once. The ArcGIS engine shows its light or dark gray canvas for it.
- **Data takes the skin's accent.** With the MapLibre engine, layers without a style of their own are drawn in the skin's accent colour (Highway orange, Midnight cyan, GIS Map green); a style you choose is kept.
- How it works: `js/basemap-themes.js` derives a theme from a skin's CSS tokens (`--paper`, `--surface`, `--ink`, `--muted`, `--line`, `--green-2`), keeping every label at 4.5:1 contrast or better; `js/engines/maplibre/basemap-theme.js` gives every layer of the OpenMapTiles styles a role (water, roads, labels, …) and recolours by role, keeping the style's zoom ranges, filters, widths and dashes. Engines advertise it as the `basemap-themes` capability (`setBasemapTheme`).
- Tests (`tests/basemap-themes.test.mjs`) derive a theme for every skin from `css/app.css` and check contrast, and run the compiler over the three OpenFreeMap styles (`tests/fixtures/openfreemap-*.json`): every layer has a role, and structure is unchanged.
- The map status no longer says "Loading ArcGIS Maps SDK" while another engine loads.

### MapLibre engine preview (open basemaps, GeoJSON)

- **A second map engine, opt-in.** Open any link with `?engine=maplibre`, or choose **Map → Map engine → MapLibre** (also in **Project → Layout & display**), which saves the choice and reopens the current map from its link. ArcGIS stays the default; nothing changes unless you choose it.
- **What it does so far:** a map drawn with MapLibre GL JS 5.24.0 on key-free [OpenFreeMap](https://openfreemap.org) styles (GIS Map basemap ids map to Liberty, Bright, Positron or Dark, so links keep their basemap id); **GeoJSON layers** from URLs and files, with visibility, opacity, single-colour styles, attribute filters, the attribute table and search, identify, queries and briefings; the camera (centre, zoom, heading and tilt) in the same GIS Map zoom levels as ArcGIS, so map links, projects and tours open on the same view in either engine; navigation buttons; and image capture for Smart images and PDFs.
- **Not yet:** ArcGIS, WMS, WFS and KML services, KML/KMZ/shapefile files, class-based styles and style suggestions, exact spatial relationships (only "in view" and box queries), geocoding search, drawing, measurement and other widgets, highlights and tour or task pins. Each says it needs the ArcGIS engine instead of failing silently; address lookups are simply skipped.
- **Optional capabilities are optional.** `MapController` gives harmless defaults when an engine lacks them (no click marker, no tour pins, no address) and reports the missing capability for the rest. With MapLibre selected the ArcGIS runtime is never downloaded; saved ArcGIS sign-ins load it only when a connection is used.
- New pure modules with Node tests (`tests/maplibre-engine.test.mjs`): `js/engines/maplibre/where.js` evaluates GIS Map's SQL where clauses (comparisons, LIKE, IN, BETWEEN, IS NULL, AND/OR/NOT) against GeoJSON properties, `geojson.js` (object IDs, fields, bounds, representative points), `basemaps.js`, and `js/engine-preference.js`.
- Fixed: two places in the interface still read the old `mapController.widgets` map, so opening a utility panel (Style, Map assistant, Field tasks) or Show legend threw after the engine host refactor. The facade now has `widgetOpen(name)`, and the boundary test catches the pattern.

### One map engine interface (phase A of multi-engine support)

- **The ArcGIS Maps SDK now sits behind one engine.** `js/map.js` moved to `js/engines/arcgis/arcgis-engine.js` (and `auth.js` to `js/engines/arcgis/arcgis-auth.js`). A provider-neutral `MapController` selects the renderer through `engine-registry.js`, exposes the existing application API, and owns cross-engine workflows such as multi-view capture, field values, distinct values and feature framing. The smaller renderer contract in `engine-interface.js` is limited to map lifecycle, layers, queries, view/identify and capture primitives, so a MapLibre engine does not have to reproduce ArcGIS-only application behavior.
- **The selected map runtime loads on demand.** ArcGIS CSS and JavaScript are no longer unconditional tags in `index.html`; `arcgis-loader.js` loads them only when the ArcGIS engine is selected. The registry and factory make engine selection explicit while preserving ArcGIS as the current default.
- **No SDK objects outside the engine.** The rest of the app works with read-only **layer handles** (`getLayers()`, `getLayer(uid)`: `uid`, `title`, `url`, `fields`, `geometryType`, `objectIdField`, `visible`, `opacity`, `where`, `rendererSpec`, `renderer` JSON, and `queryable` / `countable` / `filterable` flags), **plain features** (attributes and geometry JSON) from `queryFeatures` / `queryFeatureCount` / `queryObjectIds`, and **view targets** for `setView` (center/zoom, a saved camera or viewpoint, a feature, several features, or a bounding box). Identify (`identify(screenPoint)`), feature filters (`setFeatureFilter`), view padding, captures (`captureImage`, `captureViews`) and geocoding (`search(text)`, `reverseGeocode({ longitude, latitude })`, ready for a separate geocoder router) are engine methods too. Engine events (`map:click`, `map:ready`, `view:pointer-move`, `view:scale-change`, `view:stationary`, `layer:added`) carry plain data.
- `gisMapOnline.map` / `.view` and custom tools' `map`, `view` and `getLayers()` still hand out the SDK's own objects, now through the engine's `native()` escape hatch. The in-page API, map-v1 links, briefing, tour and field-task links and project files are unchanged.
- `tests/engine-boundary.test.mjs` fails when a module outside `js/engines/arcgis/` imports the SDK, reads a view or calls SDK layer methods. It checks the ArcGIS adapter against the renderer contract, the controller against the application facade, and engine selection through an injected factory. The complete Node suite is green, and browser checks cover shared tours, field-task framing and briefing PDF generation.

### Map assistant: chat with your map

- **Tools → Map assistant**: a chat with the AI model connected in Configure AI (local Ollama, OpenAI, Anthropic or an OpenAI-compatible endpoint) that builds **interactive maps, briefings, guided tours and field tasks**. Each action it takes shows in the conversation as it happens (with its arguments and result), Stop cancels a turn, and field tasks open as drafts to check before sharing. The composable "AI Map Assistant" panel is now the same chat.
- **Instructions without registration**: the app writes the model's system message itself on every turn: how to work from data (inspect fields first, exclude sentinel codes, take names, places and IDs from the data, never invent URLs or numbers), the map, briefing, tour and task formats, and the live map state.
- **17 tools** (`js/map-assistant.js`) over the in-page API: map state, inspect a source, search the curated datasets, query features (real names, IDs and coordinates), add/update/remove layers, suggest styles, set the view or basemap, load a whole map spec, create, generate or present a briefing, create a tour, draft a field task, and get a share link.
- **Native tool calling** for Ollama (`/api/chat`), OpenAI and OpenAI-compatible endpoints (Chat Completions) and Anthropic (Messages); a model that rejects tools is guided through fenced JSON tool calls instead, for the rest of the session.
- Tested with a local `qwen3.8:27b` through Ollama: a styled corn map (fields inspected, -1 excluded, automatic classes), a drafted briefing, a five-ballpark tour built from the layer's own names, coordinates and capacities, and a two-site field task with real object IDs.
- *Make a briefing from this view* now recognises styles that draw from an Arcade expression (those that exclude codes like -1), so their field drives the class and feature slides.
- Tours made from places can carry tilt and heading.

### Slide facts skip IDs and geometry measurements

- Feature slides no longer list a layer's IDs and geometry measurements by default (OBJECTID, GlobalID, Shape__Area, Shape__Length, SHAPE_Leng, PERIMETER and fields typed as IDs or geometry), whether the slides come from Make a briefing from this view or from adding included features. They stay in the "Facts to show" list to tick by hand. One rule, `isRoutineField` in `briefing-document.js`, decides for both.

### Philadelphia example

- The Philadelphia AI example now uses a nine-slide, two-layer briefing (police divisions with the districts drawn over them, dark 3D basemap), drafted in GIS Map Online with Make a briefing from this view. Its prompt asks a chatbot for the same briefing, and its agent recipe is one map-v1 spec with both layers and the slides (`map.json`). New link, QR code and files.

### Tour and field task examples; readable pages in light and dark mode

- **[A guided tour of eight classic ballparks](https://gismap.online/examples/tours/classic-ballparks/)**: a tour-only link and QR code that fly the 3D map from Fenway Park to Petco Park, with how to make it by hand, how to generate it from a briefing or a field task, and the tour link format for agents.
- **[A field task and its report, sent as two links](https://gismap.online/examples/field-tasks/opening-day-wayfinding/)**: a two-ballpark check sent as a link or QR code, and a sample completed report (check-in, steps, places, notes) that comes back the same way.
- Both are on the Examples page under "Guided tours and field tasks", in `llms.txt` and `llms-full.txt`, and in the sitemap (`scripts/workflow-examples.mjs`, `tests/workflow-examples.test.mjs`).
- **Content pages pass WCAG AA contrast in both themes.** Dark mode: secondary buttons ("All AI examples", "Browse datasets") had near-black text. Light mode: amber labels and grey text were too faint. Page text now lines up with the hero instead of sitting in a centred column.

### AI examples

- **[/examples/ai/](https://gismap.online/examples/ai/)**: worked examples of chatbots and AI agents making GIS Map Online maps and briefings, each with the prompt, the agent's code, the finished link, a QR code, the source files and what to check before sharing:
  - *A seven-slide briefing from one chatbot prompt*: Philadelphia police divisions, from a tested chatbot run (link, QR code and briefing JSON), plus the gismap-core recipe that rebuilds the same link.
  - *A two-layer briefing with spatial queries, built by an agent*: U.S. states with only the Major League ballparks each state contains, using slide layers, a 1-mile grow where the Ohio River is the state line, `method: "auto"` and cut transitions; the agent's check of each spatial answer is part of the example.
  - *A styled map in one link, written by a chatbot*: the readable corn-sales link with `exclude: [-1]` and `method: "auto"`.
- The examples page, `llms.txt`, `llms-full.txt`, the sitemap and `capabilities.json` link them. Generated from `scripts/ai-examples.mjs`; `tests/ai-examples.test.mjs` decodes every link against its committed files and runs the core recipes.
- **`#map=` links that carry briefing slides open presenting them**, as `#briefing=` links do (`mapSpec.load` from the API still stays quiet).
- **Fixed:** a slide's other layers now change alongside the camera move, so an interrupted or slow move no longer leaves the previous slide's layers showing.

### Briefing Features tab

- **Add included features as slides** right from the Features tab, as soon as features are included (or "Use all matching features" is on); the new slides open in the Slides tab. Features that already have a slide are not added twice.
- On desktop the Features tab is the same double-wide workspace as Slides: search, filters and selection tools on the left, the feature list on the right, so switching tabs keeps the panel's size and leaves room for more filters.

### Briefings: other layers on each slide (0.28.0)

- A briefing keeps one **main layer**, and every other loaded layer can now be part of its slides. Each map slide's details have an **Other layers** section: tick the layers to show with the main layer on that slide (unticked ones are hidden while it shows).
- **Show only related features.** On a slide about one feature, each other layer can be limited to the features with a spatial relationship to it, as the ArcGIS REST query defines them: intersects, contains (inside the feature), within (containing it), crosses, overlaps, touches, envelope intersects, index intersects, disjoint, or a DE-9IM relation; optionally after growing the feature by a distance (for example, everything within 2 miles). The layer's own service answers the query, so the result matches the REST API exactly.
- Slides store this as `layers: [{ layer, visible, relation }]` (service URLs, so it travels in briefing links, QR codes and Smart images); schema and types updated. Slides without it change no other layer, and the layers return to how they were when the presentation or PDF ends.
- Saved map views show their zoom and tilt rounded.

### Filter values

- The filter dialog's **Value** box lists the field's values as you type (a coded-value domain shows its names), so a filter can be built without knowing the data beforehand. Values come from the service's distinct values (up to 200, sorted), or a sample when the service cannot list them; a hint says how many there are.

### Briefings, Map Insight and filters (0.27.0)

- **Cut or pan between slides.** A briefing-level "Between slides" choice: *Pan and zoom* (the default) flies from one view to the next; *Cut* jumps straight there, for briefings whose slides are far apart. Stored as `transition: "cut"` in the briefing document (schema updated) and carried by briefing links, QR codes and Smart images; documents without it behave as before.
- **Map Insight** scrolls its title away with the attributes and keeps the feature tabs pinned at the top, so long attribute lists get the room.
- **Compound filters.** The layer filter dialog takes several conditions, combined with *all* (AND) or *any* (OR); each is parenthesised. Reopening the dialog shows the conditions as built.

### Briefing authoring layout

- Briefing authoring now uses a desktop two-pane layout with an independently scrollable slide outline and selected-slide settings, adds confirmed delete controls to every slide row, and removes the duplicate header QR action in favor of the existing Share & PDF workflow.
- Mobile Briefing cards now prompt people to “Tap the map to explore” for clearer map-first guidance.

### Briefing export fidelity (0.27.0)

- Briefing PDF captures now apply the same selected-feature highlight as the live slide before taking each map snapshot.
- PDF covers, workflow shares and client-API exports use one branded QR card renderer.
- Agents can call `briefing.exportQrCard()` to receive the green-band briefing QR as a PNG instead of rebuilding a bare QR code.

### Style options (0.26.0)

- **Suggested styles**, computed in the browser from a field's values: `renderers.suggest` in gismap-core (pure, so any wrapper can use it) and `layers.suggestStyles(id, { field })` in the page rank the styles that suit a field. Each option has a label, a plain-language reason, its class breaks, a `spec` that re-decides from the data and a `pinnedSpec` with fixed breaks. Skewed values (such as corn sales) get quantile classes, clustered values natural breaks, even spreads equal intervals; points get sized symbols, a coloured-point and a heat-map option; few whole-number values also get a categories option; values running from negative to positive get a diverging ramp. Sentinel codes stay out of the statistics. Also the `layer.suggestStyles` application tool.
- **Style panel: Style options.** "Suggest styles for this field" lists the options with their classes and colours; "Use this style" applies one.
- **`"method": "auto"`** and **`{ "type": "auto", "field": … }`** in RendererSpec, map-v1 and `?layer=` links (`method=auto`, `style=auto`): the app chooses when it draws the layer, so a chat-only model only has to name the field. The documented Corn example now uses `method: "auto"`.
- **Explicit `breaks`** (class upper bounds) on choropleth and graduated symbols, in specs and as `breaks=` in links: fixed classes that look the same whenever the map opens. Values beyond the first or last bound join the end classes.
- **Pinning:** when the app resolves an `auto` style it records the result with its breaks, so saved projects, map specs from `fromCurrent` and shared links show the same classes to everyone. Hand-written `auto` links re-decide each time they open.
- No server: everything runs in the browser.

### LLM discoverability

- **`/llms.txt`** ([llmstxt.org](https://llmstxt.org/) format) and **`/llms-full.txt`** (the agent guide, map-v1 and RendererSpec properties, URL parameters, error codes, the in-page and briefing API, and the catalog in one file), generated from `capabilities.json`, the schemas, `share.js` and `catalog.js`.
- **`/api/url-parameters.json`** and **`/api/catalog.json`**: every link parameter with types, values and examples, and the curated datasets with `?example=` and `?layer=` links. `capabilities.json` links all of them under `documentation`.
- **[Making maps with an AI agent](https://gismap.online/guides/ai-agents/)**: recipes for a chat-only model (a `#map=json:` link, with why Corn's `-1` is excluded), a code-running agent (`sources.inspect`, `mapSpec.validate`, `createLink`, and Python), a browser-automation agent, the error codes, and data caveats. The recipes run in the test suite.
- The app page links `/llms.txt`, `capabilities.json` and the guide from its head, and has a visually hidden "For AI agents and developers" section and a useful `noscript`. Example pages show a `?layer=` link and a minimal map spec. The sitemap lists the new files, and a Cloudflare `_headers` file serves them (and `/schemas/*`, `/js/*`) with `Access-Control-Allow-Origin: *`.
- `scripts/build-examples.mjs` now writes every generated file from `scripts/site-outputs.mjs` and `scripts/agent-docs.mjs`; CI runs it with `--check`.

### Map spec (0.25.0)

- **map-v1** (`schemas/map-v1.schema.json`): a whole map as one JSON object (title, basemap, skin, camera, up to 10 layers with filters and RendererSpec styles, legend, optional briefing), with a description on every property. It is the readable form of a `#map=` link: `#map=json:<URI-encoded JSON>` can be written by hand, even by a chat-only model (up to 8,192 characters, else `SPEC_TOO_LONG`); `#map=z…` is the same JSON compressed; `?spec=<https URL>` opens a hosted file. Older app `#map=` links still open and decode to map-v1.
- **`mapSpec`** in gismap-core (`validate`, `encode`, `decode`, `createLink`) for headless callers, and in the page (`load`, `fromCurrent`, `issues`). A spec opens with whatever is valid: a bad layer is skipped, a misspelled field keeps the service's own style with a did-you-mean, and every problem is listed in an issues panel and in `describe().state.issues`.
- **Simple styling in `?layer=` links**, index-aligned with each layer: `title`, `where`, `style` (service, simple, choropleth, graduated, categories, heatmap), `field`, `classes`, `ramp`, `exclude`, `color`, `opacity`. `?layer=` and `?example=` links now load through the map spec, the one path for links.
- Share map offers the map as a **Map spec (JSON)** file.

### Fixed

- Catalog examples whose renderers use the SDK's autocast form (such as the PM2.5 3D columns) lost their symbols when loaded from a link; they are now applied as written.

### Agent API (0.24.0)

- **`gisMapOnline.layers`**: `add(url, options)` resolves with a LayerInfo once the layer has loaded (same pipeline as "Add ArcGIS REST service" and `?layer=`), plus `list`, `get`, `update`, `remove`, `zoomTo`, `extent` and `metadata`. Options: `type`, `title`, `where` (read-only filter), `outFields`, `renderer`, `opacity`, `visible`, `ignoreServiceScaleRange`, `zoomTo`. `list()` holds data layers only; lookups match the id, the service URL with or without `/0`, or the title. Adds are all-or-nothing, and the 10-layer limit holds even for concurrent calls (`TOO_MANY_LAYERS`).
- **RendererSpec** (`schemas/renderer-v1.schema.json`): `service`, `simple`, `choropleth`, `graduated-symbols`, `categories`, `heatmap`, or raw `arcgis` JSON. Class breaks (natural breaks, quantile, equal interval) are computed from the layer's data with named ramps; `exclude` values and nulls draw grey as "No data" and stay out of the breaks. Field names are checked with a did-you-mean (`CORN_SALES` → `CORN_SALES_IN_DOLLARS`).
- **Application tools**: `layer.add`, `layer.remove`, `layer.update`, `layer.style`, `layer.filter` and `map.zoomToLayer`, with JSON Schema inputs, for `application.runTool` and listed in capabilities.json.
- **`briefing.load` is honest**: the `layerId` layer loads even with `activate: false`; `ready` resolves with `{ layers }` or rejects with `LAYER_LOAD_FAILED`; without the app it returns a warning instead of silently doing nothing.
- **Readiness and self-description**: `gisMapOnline.ready`, a `gismap:ready` window event and `<html data-gismap-state="loading|ready|error">`; `describe()` returns the capabilities plus live layers, basemap, camera, skin, mode and AI status; `camera.get/set/fitTo`.
- **`GisMapError`** with a code and an actionable hint across the public API: `INVALID_URL`, `HTTPS_REQUIRED`, `CREDENTIAL_IN_URL`, `UNSUPPORTED_LAYER_TYPE`, `TOO_MANY_LAYERS`, `LAYER_LOAD_FAILED`, `CORS_BLOCKED`, `SERVICE_ERROR`, `FIELD_NOT_FOUND`, `INVALID_SPEC`, `NOT_READY`, `NOT_FOUND`.
- **Data caveats**: `sources.inspect` adds the scale range, WGS84 extent, edit dates, feature count, statistics support and **sentinels** (codes such as -1 = "Not Disclosed", from the publisher's renderer and domains; sample-based guesses are flagged only). Statistics leave sentinels out and report `excluded`; choropleths exclude them by default; the AI context lists them as codes, not measurements.
- capabilities.json and gismap-core.d.ts describe the whole in-page API (`InPageApi`) with stability levels; `map`, `view` and `events` are experimental escape hatches. VERSION, capabilities.json and gismap-core share one version, checked by a test.

### Fixed

- Links with `?layer=` open zoomed to the data (its dense core when it spreads over half the world, such as U.S. counties with Alaska and Hawaii) instead of the whole globe. `zoom=none` keeps the starting view; `center=lon,lat` with `scale=` or `level=` sets one.
- The basemap a link asks for (`?basemap=`, `#map=`) is the one the scene starts with, so the default is never drawn and swapped mid-draw ("Could not draw Topographic: … hasLayerViewModule"). Errors from a replaced basemap's layers are not reported, and repeated layer errors show once.
- Layers hidden by the publisher's scale range say so in the Layers panel ("Hidden at this zoom (publisher limit 1:144,447)") with **Show anyway**, which is kept in the project and in share links. The Layers panel also shows when the source data was last edited.

### Changed

- Smart images no longer carry a QR card on the map; the picture stays clean, and its hidden project data opens it as before.
- Adding an ArcGIS REST or GeoJSON service by URL suggests a layer title from the service name (…/California_Historic_Fire_Perimeters/FeatureServer/0 → "California Historic Fire Perimeters"); a title typed by hand is kept.
- Every standard panel (Places, Bookmarks, Draw, Intelligence, Layers) has a dock button in its header that moves it into a right-panel tab; closing the tab puts it back. This replaces the "Open in right panel ↗" buttons in Draw and Intelligence. Panel hints ("Click the map", "Search", "1 loaded") now sit beside the title.
- New dock icons, a two-tone north-arrow needle aimed where the panel goes: into the right panel, back to the left, or out of its frame into a floating window. They replace the plain arrows on panel headers, the right-panel "open as modal" button, dialog docking and the presentation dock.
- The Briefing feature list folds like a door and, when open, fills the panel down to the footer with its own scroll (up to 400 features listed). The search Clear is now an inline ×, and Group by sits in the chip row, so the list starts higher.

- Share links carry a layer's style only when it was set in GISMap (or is small); a service's own style, which often embeds symbol images, loads with the layer anyway. A wildfire briefing link went from 11 KB to about 700 characters and fits a QR code again.
- The Briefing Features tab chooses features in more ways: **In view** lists only features in the map view (fetching ones beyond the first records loaded), **Pick on map** includes or removes features with a click, **+ Filter** adds attribute conditions (is, contains, ranges, has a value; value suggestions from the data), and **Group by** shows a field's values with counts: tap one to filter to it, or + to include the whole group. Include shown and Clear act on the list. Filters are saved with the project and the map follows them.

- Briefing share links open the briefing itself: the slides start presenting (16:9 stage on desktop, swipeable cards on phones) at the linked slide, instead of opening the authoring view. Links carry the layers with their styles and filters, the skin, basemap and view, and the slides, compressed into the URL fragment (`#briefing=…`, with `&slide=` for a deep link). Briefings too large for a QR code still share as a link, and as a briefing file that opens from `?briefing=<file URL>`. Slide features beyond the first 500 records are fetched by ID.
- Export is now **Share & export** (layer card Share button, Data and Project menus): share a styled map link and QR, make a map PDF, create a briefing, start a tour here, or export data. It warns when data filters are on, and that links, PDFs and briefings keep them.
- Skins carry into everything shared: PDFs (header, headings, tables, map frame), QR cards, and the skin travels in map and briefing links.
- Briefing records with no name-like field are labelled by ID and date (for example MODIS hotspots) instead of a shared one-letter code.

- Both PDF reports share one branded look: a header band with the mark on green (no white box), teal "GIS MAP" over gold "ONLINE", and the same framed map (green border, mark, title, date, legend).
- On desktop, Field tasks opens as a tab in the right panel instead of a separate overlay, so docking a share dialog (the ↗ button) adds a tab beside it rather than covering it.

### Added

- Pictures open maps: drop a QR card, a screenshot or a photo of a GIS Map QR code on the map, or choose **Open from a photo or QR code…** (Project menu, and **Open from a photo** on the phone's More screen, which offers the photo library and camera). Smart images still open their whole project; any other picture is searched for a QR code, decoded with the browser's BarcodeDetector or the vendored jsQR 1.4.0 (Apache-2.0), and a GIS Map Online link (the site, its preview builds or this host) opens here in its mode: map, briefing, tour, field task or location. Other links are not followed.

- One-click briefings from the map: **Share as a briefing** (Share & export) and **Make a briefing from this view** (Features and Slides tabs) build slides from the layer's style and filter and the Features-tab choices: a title slide describing the style and filter, key numbers for the styled field (scoped to the filters), counts per category or class, the chosen features or the top five by the styled number (with rank and share of total), and a sources slide. Share as a briefing goes straight to the share dialog.
- With AI configured, generated briefings get short descriptions for the opening and each feature slide (also **Describe with AI** on the Slides tab), grounded in the features' attributes and marked in the presenter notes for review.

- Briefing PDF handout: landscape, a cover with the slide list and a QR code back to the live briefing, then one page per slide laid out like the stage, with a map snapshot at each slide's view in the briefing's skin colours. Offered with the QR card from Share & PDF on the Slides tab.
- Map links (`#map=…`) open the map exactly as shared: layers, renderers, filters, opacity, basemap, camera and skin. Map PDFs show the current view framed in the skin, a layer key (style and filter), the centre coordinates and a QR code back to the live map.
- The tools work together: a styled layer becomes a briefing in one step (title and key-numbers slides, its style kept); briefing slides become a guided tour; a briefing feature can join the tour or become a field task (+ Tour, Task); briefing action items become a field task's steps; field tasks become a tour of their places, a briefing on their features (with the steps as an Actions slide), or a PDF map with its QR link; and field task links carry the styles of the layers their features come from.
- An installable web app manifest: installed GIS Map Online opens `.gmo`, `.gmop` and `.gmoatlas` files and shows its icon on them.
- Added GISMap Smart Images: Project downloads can now produce a polished PNG with a compressed, checksummed project manifest that reopens through the standard project importer. Smart images are framed in the project's skin, are offered in Share & export and beside the Map PDF when sharing a map, and open by dropping them on the map.
- Added a versioned client-side Briefing API, published JSON Schema and capabilities manifest, compressed briefing links, source inspection, and a browser-global agent interface. `briefing.createLink` returns the same full link the app shares (layers, styles, filters, skin, view) when the map has a web layer; `{ documentOnly: true }` gives a slides-only `#briefing=b1.…` link, which the app opens on the layers the URL loads (`?layer=`). Both link forms are read by one reader. A briefing document now names its data: `layerId` (best as the layer's service URL, which GISMap loads when missing) and `selection.ids`; the app writes both into the briefing it saves and generates. `?briefing=<file URL>` opens a briefing document written to the schema (alone or inside a project) as well as the app's own briefing file. The API adds `briefing.generate` and `briefing.exportPdf`; capabilities, types and schema are at 0.23.0.
- Briefing player: on desktop, slides play in a 16:9 frame over a full-screen live map (dimmed outside the frame, still pannable), with map slides showing the map in their own window. It has thumbnails, presenter notes, Reset slide, Restart, fullscreen, keyboard navigation, and `#slide=` deep links. On phones, each slide is a full-screen card that swipes vertically, with the map showing through its top; tapping the map enters exploration until Done, and long text folds behind More. Nothing a viewer does changes the saved briefing.
- Briefing slides (first slice): a Slides tab in the Briefing panel builds an ordered briefing from Title, Feature, Map and narrative, Key numbers, and Actions slides. Features become slides from the context panel (+ Slide) or all at once; slides can be reordered, duplicated, hidden and deleted, keep a saved map view or frame their feature, and Key numbers compute from the briefing data with optional filters, labelled as a sample when not all features are loaded. Preview presents the slides over the live map with keyboard navigation. The briefing is saved in the project under presentation.briefing (js/briefing-document.js).
- Field task PDFs include the task's link as a QR code and are clickable: the header opens the site, the map and QR open the task, and each coordinate opens it zoomed to that place (`at=lat,lon`) or attached feature (`feature=N`). Location Intelligence PDFs link their map and coordinates the same way.
- Links with `#at=lat,lon` open the map pinned and zoomed to that place; field task report links now also load the features' layers so they can be inspected.
- Field workers can check in from the completion screen: their position, accuracy, date and time, and the reverse-geocoded address are recorded. Task locations are reverse-geocoded on save with the same details as Location Intelligence. Both addresses and the check-in travel in the share links and appear in the CSV (new address and recorded_at columns) and PDF.
- The field task PDF adds a Task data table of the CSV rows and frames its map in the GIS Map Online brand (green border, mark, task name and date, legend), showing the task location, features and check-in.
- Opening a field task link pins its places on the map and zooms to them; an open task keeps its pins after you return to the map.
- Field tasks produce a branded PDF report (map snapshot with pinned task places, steps, features, instructions, report and photos) and a CSV. Both are offered when a task is sent back, beside the QR code, and from the received report; Share attaches the PDF where the device allows. Field workers can attach photos while completing a task.
- Field task, briefing and other workflow share dialogs now show the branded GIS Map Online QR card used for tours, with Download image and image-aware Share.
- On phones, the Field tasks screens put their main buttons (New field task; Save & share / Save draft / Cancel; Send back / Save / Back) in the same docked bar, within thumb reach.
- On phones, Briefing and Tours keep their main actions (Connect / Add file / Example, then Context; Present / Add / Share) in a full-width bar docked above the bottom navigation, the same slot the Map tools use. Their sheets open at half the screen and drag up to the top bar.
- Field tasks can be tied to a latitude and longitude alone (typed, the map center, or picked on the map); attached features are optional. Zooming to a task on a phone pins the task and shows your own position.
- "My location" now marks where you are with a dot that follows the device.
- Field tasks can be written with custom steps and up to five attached feature service features (location and object ID), then shared as a link or QR code. The recipient opens a Tasks to complete view, checks off steps and features, adds a report, and sends a return link; opening it on the assigning device records the report on the original task.
- Places keeps a list of recent places below the search box; picking a place clears the input.
- Added a desktop Workflows menu with Instant presentations, Briefing mode, Tours mode, Field tasks, and a return to the standard map; these entries left the Map menu.

### Fixed

- Zooming to an attached feature now requests it in WGS84, so services that use custom coordinate systems still zoom correctly.
- Field task maps with more than one place now frame all of them (a plain extent was ignored by the map).
- Updated five source-text tests that still described the earlier mobile layout, QR card and map-tools toggle.
- On phones, Briefing's feature list and feature context are folding sections inside the Briefing sheet instead of a panel floating over it; Context opens and scrolls to its section. Share QR no longer overlaps the panel button in the Briefing header.
- Removed the gap under the mobile Tours sheet, the floating Briefing Context button, and the Map tool sheet showing behind the floating tool row; the tool row now spans the screen and sheets sit flush on it.
- Data added from an empty Briefing now becomes its dataset right away.
- Zooming to a layer, feature, search result, or your location now frames it from directly above instead of tilting the camera toward the horizon.

## [0.18.2] - 2026-10-14

### Changed

- The Location Intelligence PDF and the field task PDF share one small PDF writer (js/pdf-document.js); map snapshots in the location report keep their proportions.
- Consolidated mobile workflows under the Tools menu, made workflow and tool selection mutually exclusive, and standardized mobile sheets at 40–60% of the viewport.
- Restored the legacy SVG icon set for mobile Map tools and fitted all five tools into a fixed, non-scrolling tray.
- Simplified the public mobile experience around Map, Briefing, Tours, and Field Tasks; Map-only tool shortcuts no longer appear on desktop or over non-map workflows.
- Replaced duplicated dashboard controls with quick Instant Presentations and a clearly gated, account-oriented Dashboard Builder placeholder.
- Unified presentation and builder skin choices through one catalog, and added QR sharing for Briefings and Field Tasks alongside Tours.

## [0.16.0] - 2026-10-09

### Added

- Added an optional versioned data-catalog manifest with stable relation names, source metadata, schemas, geometry and time roles.
- Added a local DuckDB-Wasm SQL panel that lazily loads browser feature records or HTTPS Parquet/JSON/CSV relations and permits only reviewed read-only queries.
- Added a plain-language query assistant that produces visible SQL plans and explicit, validated map-filter actions instead of executing model output directly.
- Added separate compact bottom navigation and resizable, tabbed bottom workspace layouts, plus persisted left, right, bottom, and recoverable floating-panel placement.
- Added the Tidal ’95, Portolan, Velvet Orbit, and Violet Circuit token-based application themes.
- Added an AI Map preset with a persistent dockable assistant, reviewed tool actions, progress, cancellation, and undoable map navigation.
- Added an optional full-globe layout that reuses the composable panels and collapses to standard drawers on small screens.

### Changed

- Application Builder gallery entries now report Ready, Conditional, or Added status; singleton and unavailable tools are disabled with a reason.
- Restyled panel instances and secondary actions so enabled controls no longer look disabled, and reorder arrows disable only at list boundaries.
- Layout and appearance changes now preserve the map, data, selection, analysis state, and AI conversation independently.

### Fixed

- Center the full Earth with a level camera when entering the globe layout and reverse the side-rail contours so their inner edges curve around the map.

## [0.15.40] - 2026-10-07

### Added

- Added the versioned composable application foundation: shared actions and state, validated tool and panel registries, constrained dock layout management, reusable presets, and lifecycle cleanup.
- Added Map → Customize application with reversible previews, reusable panel instances, dataset bindings, audience visibility, Edit/Present modes, and save-as-copy support.
- Added registered Attributes, Charts, Chapters, and AI Chatbot panels alongside migrated Places, Bookmarks, Draw, Intelligence, and Layers panels.
- Added branch-only development preview deployment and focused architecture tests.

### Changed

- Projects now persist a versioned `application` configuration and migrate older presentation settings without losing unknown panels or existing project content.

## [0.15.39] - 2026-10-07

### Added

- Rework Explorer around configurable title, metric, unit, timestamp, category, and source roles, with synchronized map filtering, explicit loaded/matching/selected counts, geographic scope, zoom-to-results, measurement styling, and concise location details.
- Add a linked numeric histogram and range filter, readable timestamp formatting, source links, missing-value treatment, and loaded-sample coverage notes.

### Changed

- Configure the PM2.5 example as an Explorer workflow using only the PM2.5 layer, mass concentration as its metric, provider as its categorical filter, and the publisher's `lastUpdated` field with an explicit source-data limitation.

## [0.15.38] - 2026-10-07

### Added

- Save an explicit Atlas camera snapshot for every new chapter, including center coordinates, zoom, heading, tilt, and camera position, while retaining support for older viewpoint-only chapters.
- Show the active Atlas chapter title and message over the map with previous and next chapter controls during manual navigation and story playback.

## [0.15.37] - 2026-10-07

### Fixed

- Dock dialogs through the existing workspace-panel host and suppress the delayed close event that previously moved them back out of the panel.
- Load the wildfire example from its two explicit feature-layer endpoints when root service discovery is temporarily unavailable.

### Added

- Show a live layer-card notice when a visible layer is outside its configured scale range, including whether to zoom in or out and the target scale.

## [0.15.36] - 2026-10-07

### Fixed

- Move docked dialogs into the actual application grid instead of a non-existent child, so the right panel receives the dialog rather than leaving a blank column.

## [0.15.35] - 2026-10-07

### Added

- Atlas chapters now retain the active basemap and restore it when selected.
- Atlas presentation includes a playable story sequence, with an editable one-to-120 second linger period for each chapter.

## [0.15.34] - 2026-10-07

### Fixed

- Reset browser dialog positioning when a dialog is docked so it remains a visible, stretched grid panel instead of disappearing outside the application layout.

## [0.15.33] - 2026-10-07

### Fixed

- Place docked dialogs inside the application grid rather than beside it, fixing the empty right column and invisible/unresponsive docked dialog.

## [0.15.32] - 2026-10-07

### Fixed

- Docked dialogs now occupy an application-grid column and resize the map instead of floating above it; compact layouts retain a practical side sheet.

## [0.15.31] - 2026-10-07

### Fixed

- Reopen docked dialogs as non-modal panels, leaving the map and the rest of the workspace interactive while a dialog is docked.

## [0.15.30] - 2026-10-07

### Fixed

- Made presentation dashboards exclusively own the sidebar, removed duplicate presentation banners, and debounced Explorer search rendering so typing retains input focus.

## [0.15.29] - 2026-10-07

### Added

- Added reciprocal dialog and workspace-panel controls: any app dialog can dock to the right edge, and the active right-panel tool can open in the modal shell without duplicating its content or event bindings.

## [0.15.28] - 2026-10-07

### Added

- Added interactive presentation dashboards backed by the selected project layer: Explorer has record search, categories, counts, result cards, map highlighting, and selected-record details; Briefing and Atlas now use the same record workflow with source details and setup states.

## [0.15.27] - 2026-10-07

### Fixed

- Make presentation previews visibly switch the active sidebar panels immediately and clearly label that Apply persists the selected template.

## [0.15.26] - 2026-10-07

### Fixed

- Replaced the transient map presentation banner with template-specific sidebar context, dismissed onboarding during presentation views, and reduced each template to its audience-facing tools.

## [0.15.25] - 2026-10-06

### Added

- Added project-persisted Briefing, Explorer, Atlas, and Standard presentation choices with scoped Clean Light, Dark Analytical, and Retro Print skins.

## [0.15.24] - 2026-10-06

### Fixed

- Fixed a duplicate symbology-editor variable declaration that prevented the UI module from loading.

## [0.15.23] - 2026-10-06

### Fixed

- Issued a synchronized client asset revision after the Markdown renderer update so the application entry point and UI module cannot be loaded from mismatched cached revisions.

## [0.15.22] - 2026-10-06

### Fixed

- Render Markdown tables as accessible tables in AI insights and convert them to labelled rows in Location Intelligence PDFs.
- Preserve common measurement units and punctuation in PDF reports rather than replacing them with question marks.

## [0.15.21] - 2026-10-06

### Fixed

- Updated the PM2.5 3D examples and the symbology editor to use the mass-concentration `value` field, with compact columns, realistic height scaling, and capped outliers.
- Prevented Object ID fields from being offered for numeric styling or extrusion, and limited field-style samples to 1,000 records to respect public service query limits.

## [0.15.20] - 2026-10-06

### Fixed

- Switched the OpenAI adapter from the legacy chat-completions route to the Responses API, added OpenAI connection testing, and report provider error details in the setup dialog.

## [0.15.19] - 2026-10-06

### Fixed

- Restore catalog and project renderers through the layer autocaster so 3D point-column examples load without a renderer deserialization error.

## [0.15.18] - 2026-10-06

### Added

- Added ready-to-open PM2.5 3D column examples, including a graduated concentration variant, and enabled 3D cylinder extrusion for point layers.

## [0.15.17] - 2026-10-06

### Added

- Added simple, categorized, and graduated field renderers. Field styles sample the records matching the active layer filter and are stored with the project.
- Added polygon 3D extrusion from either a fixed height or a numeric attribute field.

## [0.15.16] - 2026-10-05

### Changed

- Store renderer JSON with each layer configuration and automatically persist symbology edits for projects already saved locally. Project-file and package exports include the same renderer state.

## [0.15.15] - 2026-10-05

### Added

- Added a 0–100% fill-opacity slider to polygon layer styling.

## [0.15.14] - 2026-10-05

### Added

- Added a polygon Style option for no fill, leaving only the configurable outline visible for boundary layers.

## [0.15.13] - 2026-10-05

### Fixed

- Format ArcGIS date fields as localized dates in Map Insight and attribute tables instead of raw epoch values.
- Preserve the current camera when adding data to an established view; only a fresh, globe-level view may receive an initial layer zoom.
- Reject near-global layer extents during Zoom, preventing broad or wrapped service extents from sending the camera across the world.

## [0.15.12] - 2026-09-11

### Changed

- Expanded the active mobile Places panel and made search suggestions part of the scrollable touch area, with 48px search controls and result rows.

## [0.15.11] - 2026-09-10

### Changed

- Made the Bookmarks and Draw sidebar sections optional; add or remove either panel from the Map menu, with the preference saved in the browser.

## [0.15.10] - 2026-09-10

### Added

- Allowed Location Intelligence Report PDFs to be downloaded without AI-generated text, including clicked-location context, selected Map Insight attributes, and the live map snapshot.

### Changed

- Hide Map Insight AI controls, including feature selection and the AI action, whenever no AI provider is configured.

## [0.15.9] - 2026-09-09

### Added

- Added the GIS Map Online mark and a captured live-map snapshot to Location Intelligence Report PDFs.
- Added USA Wildfires as a featured public example, plus Recent Hurricanes, NDFD Daily Temperature, and Historical Quakes to Popular Data Services.

### Fixed

- Reported map extents now use geographic longitude and latitude instead of Web Mercator meters.

## [0.15.8] - 2026-09-09

### Added

- Added an Add all layers action to multi-layer ArcGIS Feature Service dialogs.
- Added a Location Intelligence Report PDF download with the clicked location, extent, date, and generated AI insight.

### Changed

- Empty AI questions now request a location-and-current-extent summary, and the Workspace Panel shows progress while the model is responding.

## [0.15.7] - 2026-09-09

### Fixed

- Restored a highly visible fading crosshair and pulse at the location of every map click.

## [0.15.6] - 2026-09-09

### Fixed

- Reserved phone map-canvas gestures for GIS navigation and blocked accidental browser pinch or double-tap page zooming over the map.

## [0.15.5] - 2026-09-09

### Fixed

- Restored the full-width mobile top dock for Map Insights and attribute tables, including the responsive rule that had been placing docked insights at the bottom.
- Kept the welcome panel available when opening a shared example, so its example picker remains accessible until dismissed or an explicit data action begins.
- Removed the NAIP imagery example from the public catalog and sitemap.

## [0.15.4] - 2026-09-09

### Added

- Added a Dock top layout choice for Map Insights and attribute tables. Phone viewports automatically use this full-width top dock without changing the saved desktop layout.

## [0.15.3] - 2026-09-09

### Fixed

- Made the mobile bottom toolbar an independent, fixed viewport element outside the sidebar and map containers, visible from initial load regardless of drawer state.

## [0.15.2] - 2026-09-09

### Fixed

- Replaced the mobile drawer with a permanently visible six-button toolbar. Each tool toggles compact content above the bar; Menu takes over the same area.
- Added consistent SVG icons for Menu, Places, Bookmarks, Draw, Layers, and Details, and removed mobile panel titles and workspace-launch controls.
- Added GIS Map Online branding to the welcome card on all screen sizes.

## [0.15.1] - 2026-09-09

### Changed

- Refined the phone layout around a persistent bottom toolbar with active Places, Saved, Draw, Layers, and XY content presented directly above it.
- Moved Map Insight to a resizable top dock occupying between one quarter and two fifths of the viewport, with feature tabs along the dock's lower edge.
- Replaced the floating mobile compass and menu with the GIS Map mark, moved the application menu into the bottom toolbar, and kept Project controls inside that menu.
- Constrained active mobile tool content to its drawer track so the persistent toolbar remains reachable at every supported phone height.

## [0.15.0] - 2026-09-09

### Added

- A map-first mobile shell with a translucent heading-aware compass, compact
  application-menu control, and a collapsible frosted map-navigation rail.
- A unified mobile tool drawer with horizontally scrollable Menu, Places,
  Saved, Draw, Layers, and AI controls.
- Pull gestures and compact/half/full drawer states for keeping the map visible
  while making a selected tool the only interactive panel on screen.

### Changed

- Removed the persistent mobile header and reclaimed its vertical space for the
  map.
- Mobile Workspace tools now open as a contained bottom sheet above the compact
  tool strip, and hidden drawer content is removed from keyboard and assistive-
  technology navigation.

## [0.14.0] - 2026-09-07

### Added

- A Map-menu Legend widget hosted in the resizable Workspace Panel.
- A right-panel Draw workspace with the existing point, line, polygon,
  rectangle, clear, and multi-format export actions.
- Persistent layer styling workspaces opened directly from each layer card.

### Changed

- Workspace tools now use independent, closable tabs, allowing the Basemap
  Gallery, Elevation Profile, Legend, Draw, Style, and Intelligence tools to
  remain open together without discarding one another's state.
- The left Draw panel is hidden while Draw is hosted in the Workspace Panel and
  restored when its workspace tab closes.
- The welcome card now dismisses when a layer is added or any Workspace Panel
  tool is opened, keeping it from covering active map content.
- At tablet widths, the welcome card now fits within the map area beside the
  open sidebar and uses stacked actions; on phones it waits until the overlaying
  sidebar is closed.

### Fixed

- Prevented the map workspace from collapsing into a zero-width grid column
  when the sidebar is closed at tablet-sized viewport widths.
- Prevented the sidebar and Workspace Panel from consuming the entire tablet
  viewport: they now share a vertically stacked rail when both are open, while
  Workspace becomes a bottom sheet when the sidebar is closed.

## [0.13.1] - 2026-09-06

### Added

- A dedicated AI connection guide for local Ollama, OpenAI, Anthropic Claude,
  and OpenAI-compatible API-key providers, including privacy, CORS, exact model
  tag, origin configuration, and troubleshooting guidance.
- A direct link to the guide from the Configure intelligence provider dialog.
- Zoom-to-feature navigation when a user activates a Map Insight result tab.

## [0.13.0] - 2026-09-06

### Added

- A tabbed, resizable right-panel Intelligence workspace that can remain open
  alongside the Basemap Gallery even when the main sidebar is collapsed.
- A one-click AI Insights action in Map Insight for analyzing the currently
  selected features and their location context.
- An explicit Clear insights control for AI responses.
- Per-tab close controls in the extensible Workspace Panel and a visible query
  label above each AI response. Automatic Map Insight analysis is labeled
  “Selected data query.”

### Changed

- AI responses now persist across ordinary map clicks and are replaced only
  when a new query begins or the user clears them.

### Fixed

- Routed every AI inquiry to the right Intelligence panel in top-navigation
  mode, preventing long responses from expanding the navigation workspace.
- Prevented duplicate Intelligence interfaces by hiding its navigation panel
  while the right-panel Intelligence workspace is open and restoring it when
  that workspace tab closes.

## [0.12.0] - 2026-09-06

### Added

- In-memory AI feature selection in Map Insight. The active result is included
  by default, additional result tabs can be accumulated, and each result has an
  explicit Include in AI control.
- Selected feature layer names, compact attributes, bounded geometries, clicked
  location, geocoder details, and an identified-feature summary in AI context.

### Security

- AI selections remain in page memory, reset on the next map identification,
  and are not persisted in projects or browser storage. Attribute and geometry
  limits bound the context sent to configured providers.

## [0.11.1] - 2026-09-06

### Changed

- Moved the Elevation Profile widget into the resizable right utility panel so
  it reduces the map viewport instead of covering navigation controls and map
  content; smaller screens use a contained panel overlay.

## [0.11.0] - 2026-09-06

### Added

- Breadcrumb navigation and `BreadcrumbList`/`WebPage` structured data across
  examples and guides, plus a dedicated guide index and stronger internal links.
- Consistent indexability, canonical, Open Graph, and Twitter metadata for every
  generated content page.
- Automated technical SEO checks for unique metadata, valid structured data,
  sitemap coverage, and resolvable internal links.

### Fixed

- Normalized Web Mercator ArcGIS geometries to EPSG:4326 during vector export,
  including defensive detection when a service omits spatial-reference metadata.

## [0.10.2] - 2026-09-06

### Fixed

- Removed persisted intro-card dismissal so a previous close in the same browser
  tab cannot make the card flash and automatically disappear after reload.

## [0.10.1] - 2026-09-06

### Fixed

- Kept the first-use introduction visible while projects, shared URLs, and
  operational layers initialize; it now closes only through its dismiss button
  or one of its own actions.

## [0.10.0] - 2026-09-06

### Added

- A searchable public GIS examples index generated from the in-app service
  catalog, with category, publisher, service-type, and keyword filtering.
- Curated dataset pages for USGS NAIP imagery, recent MODIS hotspots, PM2.5
  observations, and the USGS 30-day earthquake GeoJSON feed.
- Practical viewer guides for ArcGIS REST services, FeatureServers, MapServers,
  GeoJSON, and browser-based 3D GIS.
- Structured catalog metadata for stable slugs, categories, source pages,
  attribution guidance, tags, featured examples, and future validation dates.
- Build and CI checks that keep generated example pages and the sitemap aligned
  with `js/catalog.js`.
- Sanitized Markdown rendering for intelligence responses, including headings,
  lists, emphasis, links, quotations, and code.
- Search-focused homepage metadata, canonical and social-card tags, and truthful
  SoftwareApplication/WebApplication structured data.
- A compact first-use introduction with direct actions for ArcGIS REST, GeoJSON,
  local files, and curated examples.
- Public `robots.txt` and `sitemap.xml` discovery files.
- Safe shareable URLs for public remote layers, catalog examples, and the active
  basemap, including automatic loading when a recipient opens the link.
- A Project menu action that copies the current map's share link.

### Changed

- Intelligence answers can supplement map evidence with clearly distinguished
  general model knowledge and now receive detailed reverse-geocoder attributes.

### Security

- Share links reject non-web URL schemes, embedded usernames and passwords, and
  common token, API-key, and credential query parameters. Local files are never
  included.

### Fixed

- Restored full-height sidebar scrolling for long layer lists and added subtle,
  theme-aware scrollbar styling.
- Suppressed expected ArcGIS camera-animation aborts when consecutive navigation
  controls replace an in-progress movement.
- Added a dismiss control to the first-use introduction and retained the choice
  for the current browser tab.
- Prevented the optional GIS Server Directory URL field from invoking browser
  validation and trapping users when the Popular Data Services dialog is closed.

## [0.9.0] - 2026-09-04

### Added

- Browser-based GeoJSON downloads for queryable vector layers.
- Filtered-layer, current-map-extent, and entire-source export scopes.
- Paginated feature retrieval with visible progress and cancellation.
- Background Web Worker conversion and packaging to keep the map responsive.
- EPSG:4326 geometry normalization, including multipart lines and polygons.
- USGS NAIP Plus imagery in the Popular data services catalog.
- Recent MODIS hotspots, active hurricanes, PM2.5 observations, USGS seismic
  activity, NDFD wind gusts, and NDFD precipitation in Popular data services.
- A GIS Server Directory link and live ArcGIS server-endpoint browser in Popular
  data services, without copying or indexing the external directory.
- KML, KMZ, and zipped Shapefile downloads for queryable vector layers.
- GeoJSON, KML, KMZ, and zipped Shapefile export for user-drawn points, lines,
  polygons, and rectangles, including an optional current-extent scope.

### Changed

- Separated Bookmarks from Places into its own top-level workspace panel.
- Removed the Places Search/Bookmarks switcher so place search remains directly
  accessible in every navigation layout.
- Added Bookmarks to the compact mobile panel navigation.

### Fixed

- Prevented Popular Data Service buttons from submitting the unrelated GIS
  Server Directory URL field.
- Added FeatureServer-root discovery so multi-layer ArcGIS services open a layer
  picker instead of failing when treated as an individual feature layer.
- Preserved ArcGIS geometry types when SDK `toJSON()` output omits the type,
  preventing valid features from failing export as unknown geometry.
- Versioned nested catalog and export-worker modules so deployments do not retain
  stale data or conversion code from the browser cache.
- Prevented place-search suggestions from being clipped by the inline panel in
  wide top-navigation mode.

## [0.8.0] - 2026-09-04

### Added

- Adaptive side-panel and top-navigation workspace layouts.
- System, light, and dark appearance modes with an optional matching dark basemap.
- Dockable, resizable Map Insight and attribute-table dashboard panels.
- A reusable, resizable utility panel for the 3D basemap gallery.
- Configurable feature highlighting, click-cross feedback, and highlight colors.
- ArcGIS Online and Enterprise Portal OAuth connections, standalone Server token
  and web-tier connections, federation discovery, and connection diagnostics.
- WFS 2.0 service loading with GeoJSON output and retained custom parameters.
- Layer filters for ArcGIS feature services and GeoJSON feeds.
- Search-as-you-type place suggestions.

### Changed

- Consolidated Project, Data, Map, and Tools into a compact menu in top-navigation
  mode.
- ArcGIS query URLs now retain `where` and `outFields` parameters while using the
  native layer endpoint.
- Map Insight and attribute tables share the same layout and docking preferences.

### Fixed

- Corrected spatial-reference handling and extent calculation for ArcGIS features.
- Corrected zoom-to-feature behavior from attribute-table rows.
- Removed stale attribute-table content when its source layer is removed.
- Prevented search suggestions from remaining open after selection.
- Reduced map and panel flicker during feature identification.

[Unreleased]: https://github.com/geolibrerian/gismap/compare/v0.18.2...HEAD
[0.18.2]: https://github.com/geolibrerian/gismap/compare/v0.16.0...v0.18.2
[0.16.0]: https://github.com/geolibrerian/gismap/compare/v0.15.40...v0.16.0
[0.15.40]: https://github.com/geolibrerian/gismap/compare/v0.15.39...v0.15.40
[0.15.39]: https://github.com/geolibrerian/gismap/compare/v0.15.38...v0.15.39
[0.15.38]: https://github.com/geolibrerian/gismap/compare/v0.15.37...v0.15.38
[0.15.37]: https://github.com/geolibrerian/gismap/compare/v0.15.36...v0.15.37
[0.15.36]: https://github.com/geolibrerian/gismap/compare/v0.15.35...v0.15.36
[0.15.35]: https://github.com/geolibrerian/gismap/compare/v0.15.34...v0.15.35
[0.15.34]: https://github.com/geolibrerian/gismap/compare/v0.15.33...v0.15.34
[0.15.33]: https://github.com/geolibrerian/gismap/compare/v0.15.32...v0.15.33
[0.15.32]: https://github.com/geolibrerian/gismap/compare/v0.15.31...v0.15.32
[0.15.31]: https://github.com/geolibrerian/gismap/compare/v0.15.30...v0.15.31
[0.15.30]: https://github.com/geolibrerian/gismap/compare/v0.15.29...v0.15.30
[0.15.29]: https://github.com/geolibrerian/gismap/compare/v0.15.28...v0.15.29
[0.15.28]: https://github.com/geolibrerian/gismap/compare/v0.15.27...v0.15.28
[0.15.27]: https://github.com/geolibrerian/gismap/compare/v0.15.26...v0.15.27
[0.15.26]: https://github.com/geolibrerian/gismap/compare/v0.15.25...v0.15.26
[0.15.25]: https://github.com/geolibrerian/gismap/compare/v0.15.24...v0.15.25
[0.15.24]: https://github.com/geolibrerian/gismap/compare/v0.15.23...v0.15.24
[0.15.23]: https://github.com/geolibrerian/gismap/compare/v0.15.22...v0.15.23
[0.15.22]: https://github.com/geolibrerian/gismap/compare/v0.15.21...v0.15.22
[0.15.21]: https://github.com/geolibrerian/gismap/compare/v0.15.20...v0.15.21
[0.15.20]: https://github.com/geolibrerian/gismap/compare/v0.15.19...v0.15.20
[0.15.19]: https://github.com/geolibrerian/gismap/compare/v0.15.18...v0.15.19
[0.15.18]: https://github.com/geolibrerian/gismap/compare/v0.15.17...v0.15.18
[0.15.17]: https://github.com/geolibrerian/gismap/compare/v0.15.16...v0.15.17
[0.15.16]: https://github.com/geolibrerian/gismap/compare/v0.15.15...v0.15.16
[0.15.15]: https://github.com/geolibrerian/gismap/compare/v0.15.14...v0.15.15
[0.15.14]: https://github.com/geolibrerian/gismap/compare/v0.15.13...v0.15.14
[0.15.13]: https://github.com/geolibrerian/gismap/compare/v0.15.12...v0.15.13
[0.15.12]: https://github.com/geolibrerian/gismap/compare/v0.15.11...v0.15.12
[0.15.11]: https://github.com/geolibrerian/gismap/compare/v0.15.10...v0.15.11
[0.15.10]: https://github.com/geolibrerian/gismap/compare/v0.15.9...v0.15.10
[0.15.9]: https://github.com/geolibrerian/gismap/compare/v0.15.8...v0.15.9
[0.15.8]: https://github.com/geolibrerian/gismap/compare/v0.15.7...v0.15.8
[0.15.7]: https://github.com/geolibrerian/gismap/compare/v0.15.6...v0.15.7
[0.15.6]: https://github.com/geolibrerian/gismap/compare/v0.15.5...v0.15.6
[0.15.5]: https://github.com/geolibrerian/gismap/compare/v0.15.4...v0.15.5
[0.15.4]: https://github.com/geolibrerian/gismap/compare/v0.15.3...v0.15.4
[0.15.3]: https://github.com/geolibrerian/gismap/compare/v0.15.2...v0.15.3
[0.15.2]: https://github.com/geolibrerian/gismap/compare/v0.15.1...v0.15.2
[0.15.1]: https://github.com/geolibrerian/gismap/compare/v0.15.0...v0.15.1
[0.15.0]: https://github.com/geolibrerian/gismap/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/geolibrerian/gismap/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/geolibrerian/gismap/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/geolibrerian/gismap/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/geolibrerian/gismap/compare/v0.11.1...v0.12.0
[0.11.1]: https://github.com/geolibrerian/gismap/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/geolibrerian/gismap/compare/v0.10.2...v0.11.0
[0.10.2]: https://github.com/geolibrerian/gismap/compare/v0.10.1...v0.10.2
[0.10.1]: https://github.com/geolibrerian/gismap/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/geolibrerian/gismap/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/geolibrerian/gismap/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/geolibrerian/gismap/releases/tag/v0.8.0
