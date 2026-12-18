## [2.34.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.33.1...@nvidia-elements/core-v2.34.0) (2026-12-18)

### Features

* **core:** support interest invokers in dropdown groups ([15e06c8](https://github.com/NVIDIA/elements/commit/15e06c850c8e7cc3c8905066f9d92292b8af2faf))

### Bug Fixes

* **code:** container cleanup ([5e54efe](https://github.com/NVIDIA/elements/commit/5e54efe8f6274bd3a0bdc28d099c150de197aa98))
* **core:** container cleanup ([984b479](https://github.com/NVIDIA/elements/commit/984b4795eda90b4e764233a77c89e1caaaf8cf4f))
* **themes:** container token and compound property generation fix ([8818443](https://github.com/NVIDIA/elements/commit/8818443bc89c6e65661df1d397bbe98c04dad018))
* **viewport:** container cleanup ([4c61bb8](https://github.com/NVIDIA/elements/commit/4c61bb86a8a8c673f14dcdf16f0a9bed184f6d96))

## [2.33.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.33.0...@nvidia-elements/core-v2.33.1) (2026-12-18)

### Bug Fixes

* **core:** preserve form layout preferences across resizes ([ece99fb](https://github.com/NVIDIA/elements/commit/ece99fb538b56f12141f9161ac1d69594d910ec5))

## [2.33.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.32.4...@nvidia-elements/core-v2.33.0) (2026-12-17)

### Features

* **core:** listbox input ([e8f38d3](https://github.com/NVIDIA/elements/commit/e8f38d3b7c9a827b15765abbeb83192e541a93e9))
* **lint:** validate listbox controls ([323a972](https://github.com/NVIDIA/elements/commit/323a972f68420010e9441496f2b28c27ee988f98))

## [2.32.4](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.32.3...@nvidia-elements/core-v2.32.4) (2026-12-17)

### Bug Fixes

* **code:** allow graceful repeated language registration ([fde0e4e](https://github.com/NVIDIA/elements/commit/fde0e4e6ebb6cb65fb111211582e5fb3ba755b1e))
* **code:** update @lezer/python to 1.1.22 ([08600a9](https://github.com/NVIDIA/elements/commit/08600a96cb89e0ea6a92e47b0877de5e1653a00c))
* **code:** update @lezer/xml to 1.0.7 ([641acc1](https://github.com/NVIDIA/elements/commit/641acc1f47a5702bc4b07f54ece40a3d9e0cba2a))
* **core:** drop unused scoped registry mixin dependency ([80497a2](https://github.com/NVIDIA/elements/commit/80497a2c2ff753d82e63a5c19c876b99e3d90c33))

## [2.32.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.32.2...@nvidia-elements/core-v2.32.3) (2026-12-15)

### Bug Fixes

* **core:** improve popover semantics ([b15cf31](https://github.com/NVIDIA/elements/commit/b15cf31cc50d5c09af7b0b629a14e8c3a4dcd466))
* **forms:** improve command and invoker event behavior ([747bfd4](https://github.com/NVIDIA/elements/commit/747bfd4b01ddf81d3965741abaa19346eb83545f))

## [2.32.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.32.1...@nvidia-elements/core-v2.32.2) (2026-12-15)

### Features

* **foundations:** support dynamic controllers ([600a351](https://github.com/NVIDIA/elements/commit/600a3513925d020bf4823028ab9bfc0223458a26))

### Bug Fixes

* **core:** draggable grid rows and columns dynamic loading ([4ed255c](https://github.com/NVIDIA/elements/commit/4ed255ccbabf07aea68efa6c898b019bb85bd2c0))

## [2.32.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.32.0...@nvidia-elements/core-v2.32.1) (2026-12-15)

### Features

* **code:** lazily load parsers through a shared language registry ([0a7145c](https://github.com/NVIDIA/elements/commit/0a7145cb7b109f2e65e11784b47ff577a7105eb5))

### Bug Fixes

* **code:** update @lezer/javascript to 1.5.8 ([1a91511](https://github.com/NVIDIA/elements/commit/1a91511856a65173b179554f3c5054845dc6af67))
* **core:** drawer animation ([a291e92](https://github.com/NVIDIA/elements/commit/a291e926af31046a2f198b530d5bd1a9018fa99e))

## [2.32.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.31.3...@nvidia-elements/core-v2.32.0) (2026-12-14)

### Features

* **core:** add cancelable workspace close requests and fix placement ([e8f7f3f](https://github.com/NVIDIA/elements/commit/e8f7f3f759d190b39df1093d7717467c31406655))

### Bug Fixes

* **code:** update @lezer/go to 1.0.3 ([27688ea](https://github.com/NVIDIA/elements/commit/27688ead7bba6a1b582903904785f55f6a731896))
* **code:** update @lezer/html to 1.3.14 ([90e8389](https://github.com/NVIDIA/elements/commit/90e838970402fce1a1dbe2ace980b5f1732761bb))
* **core:** use kebab case for command availability events ([46f9dd4](https://github.com/NVIDIA/elements/commit/46f9dd4736eb2ca35466b723a2e0cb6efb4675cd))
* **viewport:** use kebab case for viewport events ([a89bec7](https://github.com/NVIDIA/elements/commit/a89bec789b874ca9872cc7cdb783b5be57667c80))

## [2.31.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.31.2...@nvidia-elements/core-v2.31.3) (2026-12-11)

### Features

* **viewport:** add the detailset semantic zoom family ([14ea59d](https://github.com/NVIDIA/elements/commit/14ea59dbffde1850b672756d4f004bee5f359758))

### Bug Fixes

* **core:** correct tree navigation and branch expansion state ([89596d8](https://github.com/NVIDIA/elements/commit/89596d82eff43f0f0ffe04fc24916301d8860289))
* **core:** distinguish tree row activation from embedded controls ([8223bca](https://github.com/NVIDIA/elements/commit/8223bcad6538a77e11139b3ee3b9439e4238ae6d))
* **lint:** enforce viewport detail parent ownership ([d6a7581](https://github.com/NVIDIA/elements/commit/d6a75814d8eef6cdad0c20892e341f623e23638b))

## [2.31.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.31.1...@nvidia-elements/core-v2.31.2) (2026-12-10)

### Features

* **monaco:** upgrade monaco editor to 0.58.0 ([d966204](https://github.com/NVIDIA/elements/commit/d9662043c7db8dc404452f4052499c586898b8f8))

### Bug Fixes

* **code:** theme correction ([87e5065](https://github.com/NVIDIA/elements/commit/87e506542bca9fc16ab0feb236c977a5bfd6671e))
* **core:** missing api docs ([d2c5aae](https://github.com/NVIDIA/elements/commit/d2c5aae40bccc9ba2cd9c028de063d3883d77990))
* **foundations:** api descriptions ([d69178e](https://github.com/NVIDIA/elements/commit/d69178e97e554fee6013229a6ab321f71441863e))
* **lint:** layout check for padding ([224023e](https://github.com/NVIDIA/elements/commit/224023ef6b373422103122d39c24930f7c19b503))
* **markdown:** consistent directional space and wrap balance headings ([39e51a0](https://github.com/NVIDIA/elements/commit/39e51a08b60d171105f62596c32952f83413f6f9))
* **markdown:** theme correction ([75d988b](https://github.com/NVIDIA/elements/commit/75d988b2b7dcd10346158ae0d55a950335f664d4))
* **media:** missing api docs ([27fd46c](https://github.com/NVIDIA/elements/commit/27fd46c6d9e9b6e90d28fd7a16ef9d8475c03f61))
* **monaco:** missing api docs ([dead50a](https://github.com/NVIDIA/elements/commit/dead50afbbd5a75345fb04688e4264db800845f8))
* **monaco:** restrict diagnostic documentation link activation ([d531f84](https://github.com/NVIDIA/elements/commit/d531f844f0ee928c1b836180766fd741e02c877d))
* **styles:** balance wrap for headings ([1a48837](https://github.com/NVIDIA/elements/commit/1a48837d983522adca6cb3c3ebd9104ea986344b))
* **viewport:** missing api docs ([5b93b58](https://github.com/NVIDIA/elements/commit/5b93b58ab77d3f6883eb9afdb7aeca8103b41e49))

## [2.31.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.31.0...@nvidia-elements/core-v2.31.1) (2026-12-09)

### Bug Fixes

* **cli:** cleanup dependencies ([55eb56e](https://github.com/NVIDIA/elements/commit/55eb56ef679fc6bde07e95b35a2a51628803563d))
* **core:** container type component vertical alignments ([8a71635](https://github.com/NVIDIA/elements/commit/8a71635c0ec80bf79e11b4fbfef9826895d547e4))
* **foundations:** cleanup env check ([158f5d8](https://github.com/NVIDIA/elements/commit/158f5d89f1678e1421ae03e48db8d4bc842ea0e1))
* **markdown:** trusted html parsing ([921df7a](https://github.com/NVIDIA/elements/commit/921df7a73d3acc2550269d9b3145ed1843de1464))
* **pi:** cleanup dependencies ([ed01cec](https://github.com/NVIDIA/elements/commit/ed01cecda4fd404d472f544cb39868850dea9835))

## [2.31.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.30.1...@nvidia-elements/core-v2.31.0) (2026-12-08)

### Features

* **core:** draggable grid rows and columns ([db1ecdc](https://github.com/NVIDIA/elements/commit/db1ecdc2bb02fe4f5b3fd8ff20f8add3a5ab6aaf))
* **foundations:** draggable list ([771bed6](https://github.com/NVIDIA/elements/commit/771bed6d836c94c29865340bbb3fef9477c01b28))

### Bug Fixes

* **docs:** update 3d-force-graph to 1.80.3 ([d87b639](https://github.com/NVIDIA/elements/commit/d87b639644437560fc893ecb597cb873bcc5535d))
* **viewport:** use foundations utility ([290cba5](https://github.com/NVIDIA/elements/commit/290cba59a23386d90bf005e5d1ab434a174288a9))

## [2.30.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.30.0...@nvidia-elements/core-v2.30.1) (2026-12-04)

### Bug Fixes

* **core:** readonly controller state ([c67ad89](https://github.com/NVIDIA/elements/commit/c67ad89d4fb546a08d845a5a041d5bfbeb6b631e))
* **core:** theme utility support adopted style sheets ([5388fee](https://github.com/NVIDIA/elements/commit/5388feeb21631b237b8bb6d3f775d922dd5de8a7))
* **forms:** readonly controller state ([4a4e5e3](https://github.com/NVIDIA/elements/commit/4a4e5e34fdd0e34251dbe374ab6a82f5f5057d90))
* **viewport:** expand zoom slider hit area ([717f882](https://github.com/NVIDIA/elements/commit/717f882aeeb2b5917cc977c26c227c6bcfd89a15))

## [2.30.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.29.2...@nvidia-elements/core-v2.30.0) (2026-12-03)

### Features

* **core:** add scrollbar-gutter to nve-page ([9ef37cc](https://github.com/NVIDIA/elements/commit/9ef37cc5b64cacd2a9b345f36e4b53297d79f750))

### Bug Fixes

* **code:** update @lezer/python to 1.1.20 ([99dbe38](https://github.com/NVIDIA/elements/commit/99dbe385a0caaa6bff972ef112e59758a750d0c8))

## [2.29.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.29.1...@nvidia-elements/core-v2.29.2) (2026-12-02)

### Bug Fixes

* **code:** update @lezer/markdown to 1.8.3 ([19ebd73](https://github.com/NVIDIA/elements/commit/19ebd73e2a2cdc638ac0e2229c6b11816332e515))
* **core:** update bundle d.ts file ([d643dde](https://github.com/NVIDIA/elements/commit/d643dde305f3012014a5849da72bab99f8efb07c))
* **forms:** update bundle d.ts file ([7e0e3c1](https://github.com/NVIDIA/elements/commit/7e0e3c1c9dd9a94e8d42a511c7e42395dc69c64c))

## [2.29.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.29.0...@nvidia-elements/core-v2.29.1) (2026-12-02)

### Bug Fixes

* **core:** anchor button behavior and consolidate anchor controllers ([b29c009](https://github.com/NVIDIA/elements/commit/b29c00921ce8299de6a9a0ad868972306388898c))
* **docs:** decouple local bundle copies from preview configuration ([c9b79eb](https://github.com/NVIDIA/elements/commit/c9b79eb31f6968bf589d1b7ddb93dbf2a00027f4))
* **forms:** export anchor controller for internals ([84d8f4b](https://github.com/NVIDIA/elements/commit/84d8f4bf9abb5f809904fb88d44db43036da2a59))

## [2.29.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.28.4...@nvidia-elements/core-v2.29.0) (2026-12-02)

### Features

* **core:** improve custom svg icon typing ([cdc4ab4](https://github.com/NVIDIA/elements/commit/cdc4ab494dbe1b809860b5dced3c697736ab4f7d))

### Bug Fixes

* **lint:** improve unexpected attr value check ([ac4f6b4](https://github.com/NVIDIA/elements/commit/ac4f6b4239584bffe739e9332a93cfe8073b591e))

## [2.28.4](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.28.3...@nvidia-elements/core-v2.28.4) (2026-12-01)

### Bug Fixes

* **core:** preserve modal autofocus during keyboard activation ([2885523](https://github.com/NVIDIA/elements/commit/28855234cfd464e308e113f86ab63da8924f1ebb))
* **forms:** match native button keyboard activation timing ([cb14179](https://github.com/NVIDIA/elements/commit/cb141794e823b222b347a50cc92d903400d8f32b))

## [2.28.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.28.2...@nvidia-elements/core-v2.28.3) (2026-12-01)

### Bug Fixes

* **code:** update element metadata ([1019c12](https://github.com/NVIDIA/elements/commit/1019c1265c74f75306a13e396f01aaba38e2aa6d))
* **core:** update element metadata ([bd1bf1c](https://github.com/NVIDIA/elements/commit/bd1bf1cbc5830b36dc9f6a594ba64ab57d84e4cb))
* **foundations:** update element metadata ([7fafe6f](https://github.com/NVIDIA/elements/commit/7fafe6f701e149d6a33d5227f31a76d646ff432f))
* **markdown:** update element metadata ([9f5ce31](https://github.com/NVIDIA/elements/commit/9f5ce31d156a7d7f38af7eb3f8ad57cc5898ab6a))
* **media:** update element metadata ([26c0659](https://github.com/NVIDIA/elements/commit/26c0659c408e0f1fb94bb8f0810a4d86272bd900))
* **monaco:** update element metadata ([94a8c95](https://github.com/NVIDIA/elements/commit/94a8c959f44d62bb3d29371937aec640f890f1df))
* **viewport:** update element metadata ([f33d24e](https://github.com/NVIDIA/elements/commit/f33d24e985aad1b03419399a5e56b1543ae2f5f2))

## [2.28.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.28.1...@nvidia-elements/core-v2.28.2) (2026-12-01)

### Features

* **viewport:** add standalone cdn bundle ([6f2b62e](https://github.com/NVIDIA/elements/commit/6f2b62ebb8f9981171aafe0683c37b46c59be207))

### Bug Fixes

* **cli:** update bun to 1.4.5 ([6a5fa40](https://github.com/NVIDIA/elements/commit/6a5fa40a5ecac6740828c49a48ce6163e5bfdbfb))
* **code:** update @lezer/common to 1.5.7 ([d84cd11](https://github.com/NVIDIA/elements/commit/d84cd1152dfcefd6816acf5240f87ad494cb2180))
* **code:** update @lezer/javascript to 1.5.7 ([312bf4a](https://github.com/NVIDIA/elements/commit/312bf4a9f11c603e49eb5d0458529f3c42490f2e))
* **core:** alert status for toggletip close ([b19221c](https://github.com/NVIDIA/elements/commit/b19221cc02f003528d9bae1f9a981784c39ebed9))
* **docs:** load required bundles in editable example previews ([83d5eab](https://github.com/NVIDIA/elements/commit/83d5eab8f361faa7aa71000b6829aa48910b55a6))

## [2.28.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.28.0...@nvidia-elements/core-v2.28.1) (2026-11-23)

### Features

* **code:** add code textarea and migrate syntax highlighting to lezer ([b53f94e](https://github.com/NVIDIA/elements/commit/b53f94ec61805082fb2c9cb6b08196570ff3cf44))

### Bug Fixes

* **ci:** keep multiline types on one api table row ([d3a8650](https://github.com/NVIDIA/elements/commit/d3a86504de2553ef06ba18e40670589355b81132))
* **ci:** preserve textarea closing tags in example metadata ([ee4ede2](https://github.com/NVIDIA/elements/commit/ee4ede22f4623972ba4a9609ce5e441e9ec35415))
* **core:** refresh control associations when the native input changes ([ad4a091](https://github.com/NVIDIA/elements/commit/ad4a091467260bd926f88f20529590ba4464e847))
* **docs:** preserve spacing in api descriptions ([86e466b](https://github.com/NVIDIA/elements/commit/86e466bfd358e49098f3228b32878664a11c887c))
* **lint:** accept empty values for attributes that declare them ([63811bf](https://github.com/NVIDIA/elements/commit/63811bf2a655c6d9d5fc6bed385f24cb4a450bb6))
* **lint:** flag deprecated code block language values ([5db13cf](https://github.com/NVIDIA/elements/commit/5db13cf366b99689a0600d3d38412a955be1b84c))

## [2.28.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.27.3...@nvidia-elements/core-v2.28.0) (2026-11-20)

### Features

* **core:** dot shapes and color support ([4d0622f](https://github.com/NVIDIA/elements/commit/4d0622f072ad4d5dfe73dbfa7736ed565119c13e))
* **core:** meter ([1628b4b](https://github.com/NVIDIA/elements/commit/1628b4b6d9a3c07de945907cb6319be496021c37))
* **lint:** meter ([0905529](https://github.com/NVIDIA/elements/commit/090552971692fcefd2fddc2954fbf27bed02ec74))

## [2.27.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.27.2...@nvidia-elements/core-v2.27.3) (2026-11-20)

### Bug Fixes

* **core:** drop obsolete css.escape feature probe ([7813a28](https://github.com/NVIDIA/elements/commit/7813a28dd012e8e126daeac0a7dbe79961156bc4))

## [2.27.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.27.1...@nvidia-elements/core-v2.27.2) (2026-11-19)

### Bug Fixes

* **core:** animation duration support for fixed value progress ring ([47e6309](https://github.com/NVIDIA/elements/commit/47e63097e888e81da735d16a0721c4f6ba201c54))

## [2.27.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.27.0...@nvidia-elements/core-v2.27.1) (2026-11-19)

### Features

* **code:** add code block header and footer support ([d0893df](https://github.com/NVIDIA/elements/commit/d0893df36cebcf70e8cb6f80d1736bb5dd5458c0))

### Bug Fixes

* **core:** update container values ([d00ce2d](https://github.com/NVIDIA/elements/commit/d00ce2d361795d9eb0b05f0c61ae54b04714a214))
* **themes:** layer container values and missing tests ([327981f](https://github.com/NVIDIA/elements/commit/327981ff5b80483bb31a1b091f31ffaf0696796b))

## [2.27.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.26.3...@nvidia-elements/core-v2.27.0) (2026-11-17)

### Features

* **core:** expose dashboard layouts as objects ([f508745](https://github.com/NVIDIA/elements/commit/f508745ad6291d3839efafa76a8d9601e4f5f6e1))
* **core:** expose workspace layouts as objects ([2d16a58](https://github.com/NVIDIA/elements/commit/2d16a58250234b05f98d6c54e524f6e8b3d39935))

### Bug Fixes

* **ci:** preserve complex types in framework declarations ([c33a319](https://github.com/NVIDIA/elements/commit/c33a3191c4287695daace5edec8a971fe115f564))
* **monaco:** keep css asset imports out of public declarations ([38dd1cf](https://github.com/NVIDIA/elements/commit/38dd1cf5c011eaea82e59e3bf0b79601b38944c5))

## [2.26.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.26.2...@nvidia-elements/core-v2.26.3) (2026-11-17)

### Bug Fixes

* **core:** drop overridden webkit focus ring fallback ([0697e24](https://github.com/NVIDIA/elements/commit/0697e245b9019de3749322e7cacca500ae41f248))
* **core:** remove forced dashboard scrollbars and header text truncation ([b61ba9b](https://github.com/NVIDIA/elements/commit/b61ba9b3ccf044916a2dcad3fb85933cb4981bcc))
* **forms:** use keydown for button active state ([486875c](https://github.com/NVIDIA/elements/commit/486875c082a15f2bc7a72a091759a93cfa3f8a2b))
* **pi:** update typebox to 1.4.7 ([10ebae6](https://github.com/NVIDIA/elements/commit/10ebae6d20abd93c7f196a98ea681a4f0464818c))

## [2.26.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.26.1...@nvidia-elements/core-v2.26.2) (2026-11-14)

### Bug Fixes

* **core:** drop obsolete panel transition prefix ([dead5e0](https://github.com/NVIDIA/elements/commit/dead5e0cc7cb0202e83f64cd8242755e06ac91db))

## [2.26.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.26.0...@nvidia-elements/core-v2.26.1) (2026-11-14)

### Bug Fixes

* **core:** drop obsolete progress appearance prefixes ([2192b3c](https://github.com/NVIDIA/elements/commit/2192b3c42e09842685e90c2ce5440b2005c9f7bb))
* **starters:** update [@angular](https://github.com/angular) packages to 22.2.6 ([39be6b3](https://github.com/NVIDIA/elements/commit/39be6b3fbef2498f8898210bdc58d94ba2eb42d7))

## [2.26.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.25.0...@nvidia-elements/core-v2.26.0) (2026-11-13)

### Features

* **core:** support for grid virtual-list ([32fd01e](https://github.com/NVIDIA/elements/commit/32fd01e61b004bb07c0a54ce7cb6c747b09eaa55))
* **foundations:** virtual-list ([aa4ef9e](https://github.com/NVIDIA/elements/commit/aa4ef9e20dd0ec9e4ce8a4be69c6678f11c86b12))

## [2.25.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.24.0...@nvidia-elements/core-v2.25.0) (2026-11-13)

### Features

* **core:** iframe sandbox options ([849eb85](https://github.com/NVIDIA/elements/commit/849eb854b9f96692d2607f2db4aee62b7487b05f))

## [2.24.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.23.6...@nvidia-elements/core-v2.24.0) (2026-11-13)

### Features

* **core:** add dashboard ([83e5ced](https://github.com/NVIDIA/elements/commit/83e5ced893821ab74cad106473c92ecb04443949))
* **foundations:** add placement translation keys ([a3d4d53](https://github.com/NVIDIA/elements/commit/a3d4d5386df3c71e3d273c1175b140fab04efc9d))
* **styles:** add text shimmer support ([c96b621](https://github.com/NVIDIA/elements/commit/c96b6215099331152632805a18d9638230cb3da6))

### Bug Fixes

* **lint:** add new nve-text values ([80c106e](https://github.com/NVIDIA/elements/commit/80c106e33b4d057d2f5907882b490b4a46890742))
* **pi:** update typebox to 1.4.6 ([e2635d1](https://github.com/NVIDIA/elements/commit/e2635d17980a706b044d9a3d814334de489aa72a))

## [2.23.6](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.23.5...@nvidia-elements/core-v2.23.6) (2026-11-10)

### Bug Fixes

* **core:** improve workspace performance ([3a580b8](https://github.com/NVIDIA/elements/commit/3a580b889927a3df365f149b19a4de07bd69bc10))

## [2.23.5](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.23.4...@nvidia-elements/core-v2.23.5) (2026-11-10)

### Bug Fixes

* **core:** refactor to use foundations internals ([6405764](https://github.com/NVIDIA/elements/commit/6405764abcd16224406fdc57a811cd745ec54971))
* **foundations:** add shared decorator ([fa642a4](https://github.com/NVIDIA/elements/commit/fa642a4c81c7e0ec2f00d646452bcd7d595b1e34))
* **markdown:** update to use foundations internals ([33f1490](https://github.com/NVIDIA/elements/commit/33f149046c791aad70e35b439869fd4d05efe6ed))
* **media:** update to use foundations internals ([24d2296](https://github.com/NVIDIA/elements/commit/24d2296596c18955cfe8723f0e1c67ccc53cbfeb))
* **viewport:** update to use foundations internals ([a5510ec](https://github.com/NVIDIA/elements/commit/a5510ec63d0933d0d8b245c6160e0b3bf2e1f1bc))

## [2.23.4](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.23.3...@nvidia-elements/core-v2.23.4) (2026-11-10)

### Bug Fixes

* **core:** size overlays with the dynamic viewport ([3458d95](https://github.com/NVIDIA/elements/commit/3458d9566cbf6740ced6cdf9650296e0cadfe336))

## [2.23.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.23.2...@nvidia-elements/core-v2.23.3) (2026-11-09)

### Bug Fixes

* **core:** drop obsolete scoped registry polyfill ([520e03b](https://github.com/NVIDIA/elements/commit/520e03b0244592f100edcfedc45ea2871d1cecc5))

## [2.23.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.23.1...@nvidia-elements/core-v2.23.2) (2026-11-09)

### Bug Fixes

* **core:** improve icon registry bundling performance ([64db7b9](https://github.com/NVIDIA/elements/commit/64db7b972645a624e11dd97249c49a6b0b2d60f7))
* **media:** update icon imports ([7d95c48](https://github.com/NVIDIA/elements/commit/7d95c485bfbdaa180d858fc1ecf51941342e2cdf))

## [2.23.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.23.0...@nvidia-elements/core-v2.23.1) (2026-11-07)

### Bug Fixes

* **cli:** drop unused utilities ([71dcf96](https://github.com/NVIDIA/elements/commit/71dcf96ff531cd4ef69db6e55f08fbeecb005015))
* **core:** drop unused utilities ([9e4b1bc](https://github.com/NVIDIA/elements/commit/9e4b1bc6b942de163d33ed71ae676041dd8fb4e6))
* **forms:** drop unused utilities ([c538a47](https://github.com/NVIDIA/elements/commit/c538a47e79366919f43fb8f35950c52159f40d6c))
* **themes:** correct rounding issue ([3c22eef](https://github.com/NVIDIA/elements/commit/3c22eef05362992c8a50ebc82664e6d0a76a4692))

## [2.23.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.22.5...@nvidia-elements/core-v2.23.0) (2026-11-07)

### Features

* **core:** add ghost and workspace ([c2bdec9](https://github.com/NVIDIA/elements/commit/c2bdec9701628add8dc364786023a6019660aee3))

## [2.22.5](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.22.4...@nvidia-elements/core-v2.22.5) (2026-11-06)

### Bug Fixes

* **core:** drop obsolete element internals polyfill ([bb0649c](https://github.com/NVIDIA/elements/commit/bb0649ced505ef4cfc0f050302046794a935441a))
* **docs:** update 3d-force-graph to 1.80.2 ([86a69e9](https://github.com/NVIDIA/elements/commit/86a69e92a607dc254ca7df2e3e4428ae0d6126e5))

## [2.22.4](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.22.3...@nvidia-elements/core-v2.22.4) (2026-11-06)

### Bug Fixes

* **core:** drop obsolete constructed stylesheet polyfill ([30b0684](https://github.com/NVIDIA/elements/commit/30b068411d1bd067e60935eb8ab60d8b6ad85268))

## [2.22.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.22.2...@nvidia-elements/core-v2.22.3) (2026-11-04)

### Bug Fixes

* **core:** drop obsolete formdata polyfill ([7831582](https://github.com/NVIDIA/elements/commit/78315824a2a9bfb81a615986a181d695b5bf6acc))

## [2.22.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.22.1...@nvidia-elements/core-v2.22.2) (2026-11-04)

### Bug Fixes

* **core:** drop obsolete logo color-mix fallback ([93ea57f](https://github.com/NVIDIA/elements/commit/93ea57f6ed300fce24952f5b44a4f5dc5b7b87b1))

## [2.22.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.22.0...@nvidia-elements/core-v2.22.1) (2026-11-04)

### Bug Fixes

* **core:** drop obsolete checkbox clip-path fallback ([8cddf24](https://github.com/NVIDIA/elements/commit/8cddf24eab9f15f444ddc25152277ebd864116bd))

## [2.22.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.21.1...@nvidia-elements/core-v2.22.0) (2026-11-04)

### Features

* **core:** add configurable tabs indicator animation duration ([0cc3093](https://github.com/NVIDIA/elements/commit/0cc3093056d6a6e24d9e8876fb444d3ccc0ba3b6))

## [2.21.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.21.0...@nvidia-elements/core-v2.21.1) (2026-11-04)

### Bug Fixes

* **core:** re-render bugfixes ([48e5ac4](https://github.com/NVIDIA/elements/commit/48e5ac4e5c66e0c9659e47095698fe33bfc68629))

## [2.21.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.20.3...@nvidia-elements/core-v2.21.0) (2026-11-03)

### Features

* **core:** scroll box invoker command support ([4b41419](https://github.com/NVIDIA/elements/commit/4b414197911ba0c5b3fd942f9f51a89b0768c419))

### Bug Fixes

* **core:** correct dropdown group navigation and popover rendering ([5bf985f](https://github.com/NVIDIA/elements/commit/5bf985f1b0e434e8b5d08f1b29b18accbfd65c14))
* **core:** remove obsolete inset-area popover fallback ([8a1d913](https://github.com/NVIDIA/elements/commit/8a1d9131f75c6c9879bef3413688e7a22a7d2306))
* **forms:** remove obsolete popover trigger fallback ([0973027](https://github.com/NVIDIA/elements/commit/09730270e6d81c8d9139cfb56aef9d9c5a2344f6))

## [2.20.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.20.2...@nvidia-elements/core-v2.20.3) (2026-11-03)

### Bug Fixes

* **core:** refresh menu tab order when items change ([024ff58](https://github.com/NVIDIA/elements/commit/024ff582b0d01ec8f63c629922bbf77d8e72c989))

## [2.20.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.20.1...@nvidia-elements/core-v2.20.2) (2026-11-02)

### Bug Fixes

* **cli:** update notice ([21a6510](https://github.com/NVIDIA/elements/commit/21a6510164469615358937cdf833edc05bfa9cb8))
* **core:** correct gesture termination handling ([0aab542](https://github.com/NVIDIA/elements/commit/0aab542b206b25933d921416a62f8a70c44b2723))
* **core:** iframe separate theme script and resize handling ([9391e0b](https://github.com/NVIDIA/elements/commit/9391e0beffe1751d80c2cb8da981e20906fb48a9))
* **markdown:** update notice ([1315538](https://github.com/NVIDIA/elements/commit/1315538849bc452a321c3043411fd5e555025e75))
* **pi:** update notice ([561c535](https://github.com/NVIDIA/elements/commit/561c535744d599f26fb2692f00b089ed8eac74ef))

## [2.20.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.20.0...@nvidia-elements/core-v2.20.1) (2026-11-02)

### Bug Fixes

* **cli:** update @inquirer/prompts to 8.7.5 ([8bfbeb0](https://github.com/NVIDIA/elements/commit/8bfbeb0953fae54aae4fdce15b455e2fed94a60b))
* **cli:** update marked-terminal to 7.3.1 ([d11932c](https://github.com/NVIDIA/elements/commit/d11932c791ae22a0847c00f20e5bd433d7b66444))
* **core:** remove unused polyfill ([427b3ef](https://github.com/NVIDIA/elements/commit/427b3ef8bf1fb4d70a86ede95b719e7aea1bd58e))
* **forms:** preserve managed tabindex across button state changes ([ee959b4](https://github.com/NVIDIA/elements/commit/ee959b407ad08ef158ffd3f422b57b2b895b40ba))

## [2.20.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.19.1...@nvidia-elements/core-v2.20.0) (2026-10-29)

### Features

* **core:** joystick ([a4461e1](https://github.com/NVIDIA/elements/commit/a4461e10930ec198bc43b846f7b090f5db70c371))

## [2.19.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.19.0...@nvidia-elements/core-v2.19.1) (2026-10-29)

### Features

* **foundations:** add i18n support ([074f46c](https://github.com/NVIDIA/elements/commit/074f46ce0e148d00f40e6e320abec01e6fee5704))

### Bug Fixes

* **core:** i18n refactor ([4b6e10c](https://github.com/NVIDIA/elements/commit/4b6e10cd1ac30622b030be926e2d39e7e8039f95))
* **media:** i18n refactor ([a730282](https://github.com/NVIDIA/elements/commit/a73028216d642440d5fe583584703793e38d39d9))
* **viewport:** i18n refactor ([2a6825b](https://github.com/NVIDIA/elements/commit/2a6825b24be4ed4304c2b57c91bbaf3435a5a480))

## [2.19.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.18.4...@nvidia-elements/core-v2.19.0) (2026-10-28)

### Features

* **core:** tree node invoker command support ([2d889e4](https://github.com/NVIDIA/elements/commit/2d889e485b5aad0980731821691973d57c2ee343))

### Bug Fixes

* **forms:** enable invoke method for controller ([68c8aa3](https://github.com/NVIDIA/elements/commit/68c8aa33a4d9254601b56b219ae6cc4268b54306))
* **lint:** add tree invoker command support ([bde2265](https://github.com/NVIDIA/elements/commit/bde2265de1ed48981de745d1f4ca733d28b65df0))

## [2.18.4](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.18.3...@nvidia-elements/core-v2.18.4) (2026-10-28)

### Bug Fixes

* **core:** add min-width for fit-text styling for filter chip ([7bf423e](https://github.com/NVIDIA/elements/commit/7bf423ed11413e9aa33ca4f28658a1bcac011d26))

## [2.18.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.18.2...@nvidia-elements/core-v2.18.3) (2026-10-28)

### Bug Fixes

* **code:** foundations utility functions ([aef8463](https://github.com/NVIDIA/elements/commit/aef846300b4861cc07c87ae32d844267302f62a3))
* **core:** foundations utility functions ([4618981](https://github.com/NVIDIA/elements/commit/4618981acecdd4de0ed4b225c070a4506a6fd4fd))
* **foundations:** utility exports ([9039bf0](https://github.com/NVIDIA/elements/commit/9039bf0c4fbeac17a16987b873c4de47d07fc313))
* **markdown:** foundations utility functions ([1ed4bc6](https://github.com/NVIDIA/elements/commit/1ed4bc6dfe4eef0663ab78e450af9765a2265ae2))
* **media:** foundations utility functions ([ee9b3c7](https://github.com/NVIDIA/elements/commit/ee9b3c7d18c04d3b1aa3c6bfef9dec528b9c0da1))
* **monaco:** foundations utility functions ([a62e1db](https://github.com/NVIDIA/elements/commit/a62e1db32f0331108bb6518248cbf01bedb0076d))
* **viewport:** foundations utility functions ([74fe7db](https://github.com/NVIDIA/elements/commit/74fe7db2d00c3b1cd99a99bfc97556a58d017899))

## [2.18.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.18.1...@nvidia-elements/core-v2.18.2) (2026-10-27)

### Features

* **lint:** new rules ([1352a3e](https://github.com/NVIDIA/elements/commit/1352a3e579e6a2e3d4bff29c03c91379dbd30f93))

### Bug Fixes

* **core:** migrate runtime to static lint checks ([e616f85](https://github.com/NVIDIA/elements/commit/e616f85788c699b6c89c410625a23481834e48dd))
* **docs:** prevent code block copy buttons from overflowing the page ([6972e4b](https://github.com/NVIDIA/elements/commit/6972e4b7e3dfaa936a650167c47a3d6d0cca2a35))

## [2.18.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.18.0...@nvidia-elements/core-v2.18.1) (2026-10-27)

### Features

* **foundations:** scroll box ([fa9d947](https://github.com/NVIDIA/elements/commit/fa9d947d076a9cbc356a307aa0fb1f219bb701a4))

### Bug Fixes

* **cli:** update bun to 1.4.4 ([dc0a9d4](https://github.com/NVIDIA/elements/commit/dc0a9d4079cf3d8c7251ed4dfb6ff8ce728f8be1))
* **core:** observe only host hidden changes for popover visibility ([3a2b58d](https://github.com/NVIDIA/elements/commit/3a2b58d26b7223677d8f23f8643dd6d1cc173882))
* **foundations:** missing dist publish ([5521fc0](https://github.com/NVIDIA/elements/commit/5521fc0d55e0542d028727531267241bc31f9401))

## [2.18.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.17.1...@nvidia-elements/core-v2.18.0) (2026-10-23)

### Features

* **core:** add composable tab item groups ([284eee9](https://github.com/NVIDIA/elements/commit/284eee904d77a9b84f2c122f35d95a2e18eba73e))
* **lint:** prevent nested interactive elements ([a27b402](https://github.com/NVIDIA/elements/commit/a27b40258d94e5384b3a5424dd8176fddeefee81))

### Bug Fixes

* **docs:** prevent concurrent site output writes ([cd1bfdb](https://github.com/NVIDIA/elements/commit/cd1bfdbb2e177d8a4e958feb40ab01b0c9478caf))
* **forms:** detect label anchors after named slots ([756b692](https://github.com/NVIDIA/elements/commit/756b69251f0d31aed089c3bb31ec3688866d3360))

## [2.17.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.17.0...@nvidia-elements/core-v2.17.1) (2026-10-23)

### Bug Fixes

* **core:** remove layout boxes from closed popovers ([e7e89ac](https://github.com/NVIDIA/elements/commit/e7e89acc6565d325410590e91eba9966d2161052))

## [2.17.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.16.0...@nvidia-elements/core-v2.17.0) (2026-10-23)

### Features

* **core:** add appearance option to icon button ([942be28](https://github.com/NVIDIA/elements/commit/942be28dcc0eaff9495e59386e50da791f1217fb))

### Bug Fixes

* **core:** add padding for alert banners in toggletip header ([4954ec6](https://github.com/NVIDIA/elements/commit/4954ec6715a1b24c33a6c0fa261d9bffe526c9c8))
* **core:** improve grid keynav event handling ([9045f7f](https://github.com/NVIDIA/elements/commit/9045f7fc1947bb20d93b3ac5e0489ee1126b9f2a))
* **pi:** update deps ([64d830e](https://github.com/NVIDIA/elements/commit/64d830ee361dd0e537a63d89c844c4b76e370fb3))

## [2.16.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.15.5...@nvidia-elements/core-v2.16.0) (2026-10-22)

### Features

* **code:** iframe component ([09f9a8c](https://github.com/NVIDIA/elements/commit/09f9a8cc43439b48a96185198dcd8b3ce590759b))
* **core:** progress dot ([6a1ed16](https://github.com/NVIDIA/elements/commit/6a1ed16c62ca615f3e3f5f2ffd347f357fe9d0f3))

### Bug Fixes

* **cli:** update @inquirer/prompts to 8.7.4 ([ca5c60a](https://github.com/NVIDIA/elements/commit/ca5c60a0265fbe91b898bc0922e2d14a2ce0f965))
* **cli:** update bun to 1.4.3 ([7521484](https://github.com/NVIDIA/elements/commit/7521484a82f2714594fab438eccf8d575d578def))
* **cli:** update deps ([5c2e291](https://github.com/NVIDIA/elements/commit/5c2e2911a3c0e0d59b5572077be0fe54f580312c))
* **pi:** update deps ([7edf89a](https://github.com/NVIDIA/elements/commit/7edf89ae10f5090e7612e67cafac8f25fb0c1d3b))

## [2.15.5](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.15.4...@nvidia-elements/core-v2.15.5) (2026-10-15)

### Bug Fixes

* **core:** tree node link target ([1362388](https://github.com/NVIDIA/elements/commit/1362388c6d94ba480da6854210b6c68f5d59b926))
* **viewport:** connect accessories across separate imports ([13e446d](https://github.com/NVIDIA/elements/commit/13e446d52b52491d5a7597f520b86e43f749c412))
* **viewport:** include build artifacts in releases ([7ab75d4](https://github.com/NVIDIA/elements/commit/7ab75d4477b4364557d2f0d17af15a6ad3b453a8))

## [2.15.4](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.15.3...@nvidia-elements/core-v2.15.4) (2026-10-13)

### Features

* **media:** picture in picture button ([edeec60](https://github.com/NVIDIA/elements/commit/edeec60309675c977da136ef92d1b2ab8333774f))
* **viewport:** add zoom range ([37040c9](https://github.com/NVIDIA/elements/commit/37040c91170e82d105b0e48b05b06879086566b8))
* **viewport:** simplify viewport navigation with invoker commands ([51e95fe](https://github.com/NVIDIA/elements/commit/51e95fe78d5b544b8cdff2066d85418d1d65e23a))

### Bug Fixes

* **core:** add pip i18n strings ([9b1b755](https://github.com/NVIDIA/elements/commit/9b1b755bff25aee35c0206972858301285821621))
* **docs:** match lighthouse reports by exact component tag ([16c4570](https://github.com/NVIDIA/elements/commit/16c45703a01bd6318765969dc8d5550fa7dc09bd))
* **lint:** add invoker trigger element reference ([89daf8a](https://github.com/NVIDIA/elements/commit/89daf8a3b5930f64b2f12d2d5d6a31b9d601cd26))
* **lint:** recognize command-only invoker controls ([e8d47e2](https://github.com/NVIDIA/elements/commit/e8d47e2b48bccbe69fd3835827a0841049ade4c1))

## [2.15.3](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.15.2...@nvidia-elements/core-v2.15.3) (2026-10-13)

### Bug Fixes

* **core:**  add visual tests for label truncation and max-width constraints ([4f2e6d4](https://github.com/NVIDIA/elements/commit/4f2e6d4bc0eabddc269ccc8f48ec193278cefcb8))

## [2.15.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.15.1...@nvidia-elements/core-v2.15.2) (2026-10-12)

### Features

* **monaco:** upgrade monaco editor to 0.57.0 ([4d86c93](https://github.com/NVIDIA/elements/commit/4d86c930ad22a142cf426591b6850ef63c04540a))
* **viewport:** init ([ac4651d](https://github.com/NVIDIA/elements/commit/ac4651df3bacfc68807eff2ec38e89dde0511b67))

### Bug Fixes

* **core:** migrate viewport to new package ([2ea0a3f](https://github.com/NVIDIA/elements/commit/2ea0a3f809f7b63d09c87227d56f7addc02ed544))

## [2.15.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.15.0...@nvidia-elements/core-v2.15.1) (2026-10-09)

### Features

* **media:** add media loop button ([791c76b](https://github.com/NVIDIA/elements/commit/791c76b2ae06c108a8a0b3c2e60b3fe0c4e8c72c))

### Bug Fixes

* **core:** add i18n strings ([676f543](https://github.com/NVIDIA/elements/commit/676f5434c494301ea4df09cd4dd632c7fb9ce0f1))
* **lint:** add invoker trigger elements ([417fb63](https://github.com/NVIDIA/elements/commit/417fb6304d5722fa7bb07a91886ab26da603c630))

## [2.15.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.14.0...@nvidia-elements/core-v2.15.0) (2026-10-09)

### Features

* **core:** drag handle ([cc6d5b1](https://github.com/NVIDIA/elements/commit/cc6d5b17aac74e65163d581d8525897762d714c2))

### Bug Fixes

* **forms:** missing key event check ([3854d5f](https://github.com/NVIDIA/elements/commit/3854d5fb614912eb225612bcdf308badc832093d))

## [2.14.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.13.0...@nvidia-elements/core-v2.14.0) (2026-10-08)

### Features

* **core:** tree node prefix and suffix ([bc0f2f1](https://github.com/NVIDIA/elements/commit/bc0f2f13bbc4119b1941a8102d09e3eba41f278b))

### Bug Fixes

* **cli:** update dependencies ([2a84274](https://github.com/NVIDIA/elements/commit/2a842746f3cd4055ab53414dd263511d74bad10f))
* **core:** nested background styles ([66d44e7](https://github.com/NVIDIA/elements/commit/66d44e7549f25f096d71c5fc662d805b4267bc72))

## [2.13.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.12.2...@nvidia-elements/core-v2.13.0) (2026-10-08)

### Features

* **core:** add configurable viewport zoom stops ([ff741ea](https://github.com/NVIDIA/elements/commit/ff741eac903e2543c0fa3b9fefc8ef28a5e82d90))

### Bug Fixes

* **forms:** form state restore callback types ([8a060db](https://github.com/NVIDIA/elements/commit/8a060db7366b54ec22e8163a36ee18613a0c479c))

## [2.12.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.12.1...@nvidia-elements/core-v2.12.2) (2026-10-07)

### Bug Fixes

* **core:** clean up combobox option observers across connections ([3af4742](https://github.com/NVIDIA/elements/commit/3af4742f53a3d6c09b59b0ac445da9bb268de73e))

## [2.12.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.12.0...@nvidia-elements/core-v2.12.1) (2026-10-07)

### Bug Fixes

* **ci:** preserve authored contents in example metadata ([0ea8618](https://github.com/NVIDIA/elements/commit/0ea86182b4c654c4d8301bad7fbc06f0d3b11187))
* **core:** preserve accessors during property observation ([37c137d](https://github.com/NVIDIA/elements/commit/37c137d305273cbf4382908cd00d0ca2dd273036))
* **docs:** preserve example content through html processing ([7055d3c](https://github.com/NVIDIA/elements/commit/7055d3ce12a10b0e494da9c73c8f34fce62b9884))
* **docs:** preserve example source during development reloads ([162082b](https://github.com/NVIDIA/elements/commit/162082b8bead05283646ae68ad3ecd391be8c962))
* **docs:** prevent runtime errors when loading examples pages in dev ([1d57c69](https://github.com/NVIDIA/elements/commit/1d57c690819c009a1abac037b00f631d18db076a))

## [2.12.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.11.2...@nvidia-elements/core-v2.12.0) (2026-10-05)

### Features

* **core:** add dot and cross patterns to viewport gridlines ([2693005](https://github.com/NVIDIA/elements/commit/26930057a5e4da4a0c2fb0d9fcfebf95c3dd9bc3))

## [2.11.2](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.11.1...@nvidia-elements/core-v2.11.2) (2026-10-02)

### Bug Fixes

* **core:** resolve page panel stacking and visibility ([3bd2fc9](https://github.com/NVIDIA/elements/commit/3bd2fc9d2e3fa9ba740a486cd7a826bb17ffcaa2))
* **pi:** update to pi.dev 1.0.0 ([3d44c15](https://github.com/NVIDIA/elements/commit/3d44c159c4c45b38789aa96615faaf0f97e798f6))

## [2.11.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.11.0...@nvidia-elements/core-v2.11.1) (2026-10-01)

### Bug Fixes

* **core:** debounce scroll tracking state updates ([ce5b688](https://github.com/NVIDIA/elements/commit/ce5b688310d13dcc51e26bd0434599fecc610e4b))
* **docs:** correct example api mapping and summary fallback ([f0dd837](https://github.com/NVIDIA/elements/commit/f0dd837756f44f05f1c115384d18e02a40cff32d))

## [2.11.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.10.0...@nvidia-elements/core-v2.11.0) (2026-09-30)

### Features

* **core:** menu group ([d9a24e9](https://github.com/NVIDIA/elements/commit/d9a24e961e1c5394367e7ae9bf931d9e1e2d58b0))

### Bug Fixes

* **cli:** ui resources ([166a537](https://github.com/NVIDIA/elements/commit/166a5374c9aa022a2cc86c262d5165acdee7112e))

## [2.10.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.9.0...@nvidia-elements/core-v2.10.0) (2026-09-30)

### Features

* **core:** add viewport minimap ([c3cc189](https://github.com/NVIDIA/elements/commit/c3cc1891132f6ae6ab27c94fcdfe79d38b592230))
* **pi:** pi extension ([88dea55](https://github.com/NVIDIA/elements/commit/88dea552fd28da8a31c95ff713218bda73d64e64))

### Bug Fixes

* **cli:** mcp app rendering and schema tools ([5cf5f51](https://github.com/NVIDIA/elements/commit/5cf5f51e8b77468451024a9a31f247ac0beb5373))
* **cli:** update marked to 18.0.14 ([b24d6cb](https://github.com/NVIDIA/elements/commit/b24d6cb07ee47cf392214e0a934f1caee31eb510))
* **lint:** update eslint ([2a3ad12](https://github.com/NVIDIA/elements/commit/2a3ad1217db5aadfdef4a89f796f96348dc0f330))

## [2.9.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.8.1...@nvidia-elements/core-v2.9.0) (2026-09-24)

### Features

* **core:** add viewport ([0e9e892](https://github.com/NVIDIA/elements/commit/0e9e892de5d41c2a64d1e9adcfaa7a9df2c4deef))

### Bug Fixes

* **cli:** update bun to 1.4.2 ([0e84e28](https://github.com/NVIDIA/elements/commit/0e84e2880ca5ff09405d0d88d16ef12d9341623e))
* **core:** enhance gesture recognizer ([0be2399](https://github.com/NVIDIA/elements/commit/0be2399b37982fde94c061ed811c280b29e3a3ae))

## [2.8.1](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.8.0...@nvidia-elements/core-v2.8.1) (2026-09-23)

### Features

* **lint:** improve slotted element checks ([0e1985d](https://github.com/NVIDIA/elements/commit/0e1985deb9edba09cbcbd9eec121e445d3559624))

### Bug Fixes

* **cli:** update @inquirer/prompts to 8.7.2 ([b6984b5](https://github.com/NVIDIA/elements/commit/b6984b58a80a666b7a83aac1e109337e90c469d1))
* **core:** textarea slots ([0f8fb33](https://github.com/NVIDIA/elements/commit/0f8fb33a38c60a08aaf37e774a92338cf5416401))
* **lint:** skip generated eleventy vite directories in eslint ([92e5d50](https://github.com/NVIDIA/elements/commit/92e5d506fe0a951c354641a1aad2b1a9dd75a212))

## [2.8.0](https://github.com/NVIDIA/elements/compare/@nvidia-elements/core-v2.7.3...@nvidia-elements/core-v2.8.0) (2026-09-19)

### Features

* **code:** support code element slot content ([25486f5](https://github.com/NVIDIA/elements/commit/25486f52fa95ac2cb865a20748467d4d5729e673))
* **core:** tag slots ([c4e0edd](https://github.com/NVIDIA/elements/commit/c4e0edd7b5bdd8c619ca969fd537352466fc759a))
* **lint:** support markdown linting ([652e751](https://github.com/NVIDIA/elements/commit/652e7517bb9c0f17a2e4cc1a4760206f414b24d2))

### Bug Fixes

* **ci:** ignore test runner artifacts in knip cache ([7415260](https://github.com/NVIDIA/elements/commit/74152608703345d5507ba5f64e5f1535f98b36e3))
* **ci:** pin conventionalcommits preset for release notes ([6c93057](https://github.com/NVIDIA/elements/commit/6c93057adec0a1d8fb22335a84af1bb4b9be41ae))
* **cli:** improve skill tool call and creation steps ([b30455c](https://github.com/NVIDIA/elements/commit/b30455cad0deab646ad20ccd18bdafda39056860))
* **docs:** align card presentation ([f811f0a](https://github.com/NVIDIA/elements/commit/f811f0a685ffcb95c68c6bd2bb48129cf8349561))
* **docs:** align card title typography ([056404a](https://github.com/NVIDIA/elements/commit/056404a2a6717e325106cd78bda82983e2f76d90))
* **docs:** correct jsdelivr bundle urls ([c7432be](https://github.com/NVIDIA/elements/commit/c7432be0394225f3d9d7b2c193b7e491c751c9a9))
* **docs:** make page title weights consistent ([07bc98b](https://github.com/NVIDIA/elements/commit/07bc98b12a646f4050d2cc873d7ed3a00b8304f7))
* **docs:** refine navigation group titles ([2e3c3e0](https://github.com/NVIDIA/elements/commit/2e3c3e089e07c0b2f261a58bd966bf2f772333a9))
* **docs:** update responsive pattern icon ([6126e1c](https://github.com/NVIDIA/elements/commit/6126e1c2bc9fff2a222ce81c88f51de47149cad7))
* **docs:** use canvas background for component headers ([5547c47](https://github.com/NVIDIA/elements/commit/5547c473f0f20dffe29ac8de8a24513126c56f99))
* **lint:** no-excessive-primary-actions rule to handle popover elements ([398c0df](https://github.com/NVIDIA/elements/commit/398c0df6a2987e8ece663d8c2994d1626a1b2596))
* **media:** since version release ([583f6bc](https://github.com/NVIDIA/elements/commit/583f6bcd5384e4d4c5ca953b2f9e74cfbb313750))

## <small>2.7.3 (2026-09-03)</small>

* fix(core): control message metadata ([1abec58](https://github.com/NVIDIA/elements/commit/1abec58))
* fix(core): format bytes ([385fd83](https://github.com/NVIDIA/elements/commit/385fd83))
* fix(core): pointer solid icon ([bf3ff31](https://github.com/NVIDIA/elements/commit/bf3ff31))
* fix(core): update icons with aspect ratios ([2021d95](https://github.com/NVIDIA/elements/commit/2021d95))
* fix(lint): allow external svg icon sources ([c55f4df](https://github.com/NVIDIA/elements/commit/c55f4df))
* fix(lint): suggest removing slot="default" when unnamed slot is not first ([84372f1](https://github.com/NVIDIA/elements/commit/84372f1))
* fix(starters): update nuxt to 4.5.2 ([0862866](https://github.com/NVIDIA/elements/commit/0862866))
* chore(core): fix minor lint errors for semantic class names ([72d69e7](https://github.com/NVIDIA/elements/commit/72d69e7))
* chore(docs): improve starter and doc metadata descriptions ([35fde16](https://github.com/NVIDIA/elements/commit/35fde16))
* chore(internals): add performance eslint rules for typescript ([82864ac](https://github.com/NVIDIA/elements/commit/82864ac))
* chore(internals): add performance optimization skill ([b1c93f7](https://github.com/NVIDIA/elements/commit/b1c93f7))
* chore(lint): cover select slot exception and drop dead branch ([7d6e430](https://github.com/NVIDIA/elements/commit/7d6e430))
* chore(release): @nvidia-elements/lint-v2.5.1 [skip ci] ([76be6e6](https://github.com/NVIDIA/elements/commit/76be6e6))
* chore(release): @nvidia-elements/lint-v2.5.2 [skip ci] ([ab0a431](https://github.com/NVIDIA/elements/commit/ab0a431))

## <small>2.7.2 (2026-09-03)</small>

* fix(core): restore tree keyboard navigation ([e024c11](https://github.com/NVIDIA/elements/commit/e024c11))
* chore(lint): cover remaining branches in deprecated css import rule ([eae65bb](https://github.com/NVIDIA/elements/commit/eae65bb))
* chore(monaco): update esbuild to 0.28.2 ([aca8979](https://github.com/NVIDIA/elements/commit/aca8979))
* chore(release): @nvidia-elements/cli-v2.2.2 [skip ci] ([9bb4c3f](https://github.com/NVIDIA/elements/commit/9bb4c3f))
* chore(release): @nvidia-elements/lint-v2.5.0 [skip ci] ([3f7089b](https://github.com/NVIDIA/elements/commit/3f7089b))

## <small>2.7.1 (2026-09-01)</small>

* fix(cli): update dependencies and migration skill ([932ffce](https://github.com/NVIDIA/elements/commit/932ffce))
* fix(core): support solid icon variants and icon registry aliases ([e455331](https://github.com/NVIDIA/elements/commit/e455331)), closes [PR#264](https://github.com/PR/issues/264)
* chore(docs): icon demo filter for solid appearance ([332646b](https://github.com/NVIDIA/elements/commit/332646b))
* feat(lint): add additional icon alias deprecations ([a574e85](https://github.com/NVIDIA/elements/commit/a574e85))

## 2.7.0 (2026-09-01)

* feat(core): add internal gesture and key navigation controllers ([3b46234](https://github.com/NVIDIA/elements/commit/3b46234))
* chore(core): add basic bench tests ([809ac39](https://github.com/NVIDIA/elements/commit/809ac39))
* chore(internal): add support for bench testing ([50f9dda](https://github.com/NVIDIA/elements/commit/50f9dda))
* chore(internals): enable chromium gpu access for test runners ([186198a](https://github.com/NVIDIA/elements/commit/186198a))

## <small>2.6.1 (2026-09-01)</small>

* fix(cli): update marked to 18.0.11 ([cb9a5e3](https://github.com/NVIDIA/elements/commit/cb9a5e3))
* fix(core): improve viewport height bounds for nve-page ([7c3b839](https://github.com/NVIDIA/elements/commit/7c3b839))
* fix(starters): update solid-js to 1.9.15 ([1753732](https://github.com/NVIDIA/elements/commit/1753732))
* chore(ci): fix broken vale script ([221d453](https://github.com/NVIDIA/elements/commit/221d453))
* chore(core): cover remaining truncateText edge cases ([dba4a11](https://github.com/NVIDIA/elements/commit/dba4a11))
* chore(docs): update what's new skill and august update ([7ee3b01](https://github.com/NVIDIA/elements/commit/7ee3b01))
* chore(forms): drop unnecessary boolean conversion in select mixin ([870061c](https://github.com/NVIDIA/elements/commit/870061c))
* chore(forms): remove unnecessary boolean conversion in button mixin ([f01bfa4](https://github.com/NVIDIA/elements/commit/f01bfa4))
* chore(release): @nvidia-elements/cli-v2.2.1 [skip ci] ([78b18c1](https://github.com/NVIDIA/elements/commit/78b18c1))
* chore(starters): update vite-plugin-solid to 2.11.14 ([41c1f68](https://github.com/NVIDIA/elements/commit/41c1f68))

## 2.6.0 (2026-08-28)

* chore(core): cover source cdn bundle entry in unit tests ([eefd842](https://github.com/NVIDIA/elements/commit/eefd842))
* chore(core): remove redundant icon appearance attr ([2606d8b](https://github.com/NVIDIA/elements/commit/2606d8b))
* chore(core): update import bundle budget ([fd53ccf](https://github.com/NVIDIA/elements/commit/fd53ccf))
* chore(release): @nvidia-elements/code-v2.0.4 [skip ci] ([ab0bd2a](https://github.com/NVIDIA/elements/commit/ab0bd2a))
* feat(core): add icon appearances ([d20ccf3](https://github.com/NVIDIA/elements/commit/d20ccf3))
* fix(starters): update @angular/* to 22.1.4 ([3370f7d](https://github.com/NVIDIA/elements/commit/3370f7d))

## <small>2.5.3 (2026-08-28)</small>

* fix(code): bundle side effects ([13f6528](https://github.com/NVIDIA/elements/commit/13f6528))
* fix(core): bundle side effects ([d29d5e6](https://github.com/NVIDIA/elements/commit/d29d5e6))
* chore(core): remove unnecessary boolean conversion in drawer ([c5b667c](https://github.com/NVIDIA/elements/commit/c5b667c))
* chore(lint): cover display suggestion and empty global attributes ([4adb1a9](https://github.com/NVIDIA/elements/commit/4adb1a9))
* chore(release): @nvidia-elements/code-v2.0.3 [skip ci] ([e3c6f87](https://github.com/NVIDIA/elements/commit/e3c6f87))
* chore(starters): update @vitejs/plugin-vue to 6.0.8 ([0ef5277](https://github.com/NVIDIA/elements/commit/0ef5277))

## <small>2.5.2 (2026-08-26)</small>

* fix(code): bundle treeshaking ([cf6beb7](https://github.com/NVIDIA/elements/commit/cf6beb7))
* fix(core): bundle treeshaking ([e3e80be](https://github.com/NVIDIA/elements/commit/e3e80be))
* fix(starters): update angular to 22.1.3 ([273d4e9](https://github.com/NVIDIA/elements/commit/273d4e9))
* chore(ci): enable bundle tree shaking ([4786255](https://github.com/NVIDIA/elements/commit/4786255))
* chore(core): remove unnecessary boolean conversion in dialog ([a4f4f6c](https://github.com/NVIDIA/elements/commit/a4f4f6c))
* chore(docs): enhance import rewriting logic and add unit tests ([6910812](https://github.com/NVIDIA/elements/commit/6910812))
* chore(release): @nvidia-elements/cli-v2.2.0 [skip ci] ([f472bf0](https://github.com/NVIDIA/elements/commit/f472bf0))
* feat(cli): improve validation commands ([0a9586b](https://github.com/NVIDIA/elements/commit/0a9586b))

## <small>2.5.1 (2026-08-25)</small>

* chore(docs): update icon notice ([6647b0b](https://github.com/NVIDIA/elements/commit/6647b0b))
* fix(core): gauge fill alignment ([2bef645](https://github.com/NVIDIA/elements/commit/2bef645))

## 2.5.0 (2026-08-25)

* feat(core): add format-truncate ([d6c0f2e](https://github.com/NVIDIA/elements/commit/d6c0f2e))
* chore(forms): cover select default value before connect ([724ee3f](https://github.com/NVIDIA/elements/commit/724ee3f))
* chore(release): @nvidia-elements/lint-v2.4.0 [skip ci] ([963c501](https://github.com/NVIDIA/elements/commit/963c501))
* chore(starters): update @tsconfig/node20 to 20.1.10 ([8c23a01](https://github.com/NVIDIA/elements/commit/8c23a01))

## <small>2.4.1 (2026-08-25)</small>

* fix(core): missing animation timing for progress-bar ([05150d4](https://github.com/NVIDIA/elements/commit/05150d4))
* fix(styles): native text-box support ([d562bb2](https://github.com/NVIDIA/elements/commit/d562bb2))
* fix(themes): update default status contrast ([52af067](https://github.com/NVIDIA/elements/commit/52af067))
* feat(lint): add css rules ([c876f89](https://github.com/NVIDIA/elements/commit/c876f89))
* chore(ci): introduce agent skill for dependency upgrades ([1b8d80a](https://github.com/NVIDIA/elements/commit/1b8d80a))
* chore(ci): update node and pnpm versions ([30681a9](https://github.com/NVIDIA/elements/commit/30681a9))
* chore(core): update visual snapshots ([ba2ecf5](https://github.com/NVIDIA/elements/commit/ba2ecf5))
* chore(lint): cover remaining slot-value rule branches ([eb8eb7a](https://github.com/NVIDIA/elements/commit/eb8eb7a))
* chore(lint): cover valid package.json paths in library-dependencies rule ([b740405](https://github.com/NVIDIA/elements/commit/b740405))
* chore(release): @nvidia-elements/styles-v2.1.3 [skip ci] ([e5f00e3](https://github.com/NVIDIA/elements/commit/e5f00e3))
* chore(release): @nvidia-elements/themes-v2.0.1 [skip ci] ([acd6d9f](https://github.com/NVIDIA/elements/commit/acd6d9f))

## 2.4.0 (2026-08-21)

* feat(core): swap reviewed icon svgs ([f5f232e](https://github.com/NVIDIA/elements/commit/f5f232e))
* chore(forms): cover unset disabled aria in state controller ([e617567](https://github.com/NVIDIA/elements/commit/e617567))

## <small>2.3.2 (2026-08-21)</small>

* fix(ci): stabilize monaco worker bundle lighthouse checks ([0f18d6c](https://github.com/NVIDIA/elements/commit/0f18d6c))
* fix(core): add initial selected item focus handling for tabs ([9d617f4](https://github.com/NVIDIA/elements/commit/9d617f4))
* chore(ci): setup scene and plot ([0b11cf8](https://github.com/NVIDIA/elements/commit/0b11cf8))
* chore(ci): update skills ([cae20ef](https://github.com/NVIDIA/elements/commit/cae20ef))
* chore(cli): remove unnecessary boolean conversion in isInteractiveTerminal ([993cd55](https://github.com/NVIDIA/elements/commit/993cd55))
* chore(code): cover bash language registration in codeblock tests ([e4b7943](https://github.com/NVIDIA/elements/commit/e4b7943))
* chore(code): cover toml language registration in codeblock tests ([1ae15fa](https://github.com/NVIDIA/elements/commit/1ae15fa))
* chore(core): cover cdn bundle global state flag ([361b45e](https://github.com/NVIDIA/elements/commit/361b45e))
* chore(core): cover duplicate package version audit log ([4d93214](https://github.com/NVIDIA/elements/commit/4d93214))
* chore(docs): cleanup nav links ([702ba6c](https://github.com/NVIDIA/elements/commit/702ba6c))
* chore(internals): adopt no-unnecessary-type-conversion lint rule ([b845d33](https://github.com/NVIDIA/elements/commit/b845d33))
* chore(monaco): un-skip json schema validation test ([8ae0988](https://github.com/NVIDIA/elements/commit/8ae0988))
* chore(styles): remove invalid overflow-wrap visual quarantine ([8d03d28](https://github.com/NVIDIA/elements/commit/8d03d28))
* chore(styles): remove unreliable text-transforms visual ([681d052](https://github.com/NVIDIA/elements/commit/681d052))

## <small>2.3.1 (2026-08-12)</small>

* fix(core): update icon build script ([ad3d51c](https://github.com/NVIDIA/elements/commit/ad3d51c))
* chore(ci): agent ci skills and nightly build ([58a64b2](https://github.com/NVIDIA/elements/commit/58a64b2))
* chore(ci): fix missing release config ([3fd90ca](https://github.com/NVIDIA/elements/commit/3fd90ca))
* chore(ci): update notice files ([5c83add](https://github.com/NVIDIA/elements/commit/5c83add))
* chore(release): @nvidia-elements/cli-v2.1.10 [skip ci] ([ba58c2e](https://github.com/NVIDIA/elements/commit/ba58c2e))

## 2.3.0 (2026-08-07)

* fix(cli): update dependencies ([ff596a1](https://github.com/NVIDIA/elements/commit/ff596a1))
* fix(forms): respect event default prevention ([5618862](https://github.com/NVIDIA/elements/commit/5618862))
* chore(ci): lint rules and skill for component registration and testing ([6c7fea0](https://github.com/NVIDIA/elements/commit/6c7fea0))
* chore(ci): update metadata ([b7120bf](https://github.com/NVIDIA/elements/commit/b7120bf))
* chore(docs): add component preview to card list ([c7e16a5](https://github.com/NVIDIA/elements/commit/c7e16a5))
* chore(release): @nvidia-elements/forms-v2.0.6 [skip ci] ([c977b1a](https://github.com/NVIDIA/elements/commit/c977b1a))
* feat(core): format-bytes ([bfd2e5e](https://github.com/NVIDIA/elements/commit/bfd2e5e))
* feat(media): init ([859c8f9](https://github.com/NVIDIA/elements/commit/859c8f9))

## <small>2.2.3 (2026-08-05)</small>

* fix(cli): workspace dependency ([5ecbd96](https://github.com/NVIDIA/elements/commit/5ecbd96))
* fix(core): size height calculation ([204aa52](https://github.com/NVIDIA/elements/commit/204aa52))
* fix(core): update fit-text input to native field sizing ([cadc33c](https://github.com/NVIDIA/elements/commit/cadc33c))
* fix(styles): add width rule for row layout with space-between alignment ([61113ad](https://github.com/NVIDIA/elements/commit/61113ad))
* chore(ci): add github dependabot skill ([4cb37a7](https://github.com/NVIDIA/elements/commit/4cb37a7))
* chore(ci): enhance ci performance profiling and add new scripts ([ef0a912](https://github.com/NVIDIA/elements/commit/ef0a912))
* chore(ci): update dependencies ([4601239](https://github.com/NVIDIA/elements/commit/4601239))
* chore(ci): update metadata and test coverage report ([216a7a9](https://github.com/NVIDIA/elements/commit/216a7a9))
* chore(docs): july update ([59d3f83](https://github.com/NVIDIA/elements/commit/59d3f83))
* chore(release): @nvidia-elements/cli-v2.1.9 [skip ci] ([651abf3](https://github.com/NVIDIA/elements/commit/651abf3))
* chore(release): @nvidia-elements/lint-v2.3.0 [skip ci] ([35bb729](https://github.com/NVIDIA/elements/commit/35bb729))
* chore(release): @nvidia-elements/styles-v2.1.2 [skip ci] ([71fab6c](https://github.com/NVIDIA/elements/commit/71fab6c))
* feat(lint): add rule to restrict container="full" usage ([a634e39](https://github.com/NVIDIA/elements/commit/a634e39))

## <small>2.2.2 (2026-07-30)</small>

* fix(cli): update mcp sdk ([0640e11](https://github.com/NVIDIA/elements/commit/0640e11))
* fix(core): drawer positioning ([f66cab0](https://github.com/NVIDIA/elements/commit/f66cab0))
* fix(core): update select size handling and improve layout ([6af535d](https://github.com/NVIDIA/elements/commit/6af535d))
* chore(docs): add design md file ([5c63566](https://github.com/NVIDIA/elements/commit/5c63566))
* chore(docs): fix sitemap ([7c9f059](https://github.com/NVIDIA/elements/commit/7c9f059))
* chore(release): @nvidia-elements/cli-v2.1.7 [skip ci] ([3fcca0d](https://github.com/NVIDIA/elements/commit/3fcca0d))
* chore(release): @nvidia-elements/cli-v2.1.8 [skip ci] ([1521595](https://github.com/NVIDIA/elements/commit/1521595))

## <small>2.2.1 (2026-07-28)</small>

* fix(cli): update mcp deps ([a7d5f7c](https://github.com/NVIDIA/elements/commit/a7d5f7c))
* fix(core): improve api custom elements schema ([6b299e3](https://github.com/NVIDIA/elements/commit/6b299e3))
* fix(styles): default line heights ([d13ea94](https://github.com/NVIDIA/elements/commit/d13ea94))
* chore(ci): update hugo starter to use mise defined binary ([29211a7](https://github.com/NVIDIA/elements/commit/29211a7))
* chore(docs): feed title ([e7f3717](https://github.com/NVIDIA/elements/commit/e7f3717))
* chore(docs): whats new page and skill ([9c6f1b2](https://github.com/NVIDIA/elements/commit/9c6f1b2))
* chore(release): @nvidia-elements/lint-v2.2.0 [skip ci] ([0a6b54e](https://github.com/NVIDIA/elements/commit/0a6b54e))
* chore(release): @nvidia-elements/styles-v2.1.1 [skip ci] ([d6ce1a6](https://github.com/NVIDIA/elements/commit/d6ce1a6))
* feat(lint): add rule to limit excessive primary actions ([e67fa69](https://github.com/NVIDIA/elements/commit/e67fa69))

## 2.2.0 (2026-07-24)

* chore(ci): enforce html custom data package contracts ([39ba85c](https://github.com/NVIDIA/elements/commit/39ba85c))
* chore(ci): update lighthouse ([73584d2](https://github.com/NVIDIA/elements/commit/73584d2))
* chore(release): @nvidia-elements/forms-v2.0.5 [skip ci] ([c0e8291](https://github.com/NVIDIA/elements/commit/c0e8291))
* chore(release): @nvidia-elements/lint-v2.1.3 [skip ci] ([2c2320d](https://github.com/NVIDIA/elements/commit/2c2320d))
* chore(release): @nvidia-elements/markdown-v2.0.3 [skip ci] ([287e6c3](https://github.com/NVIDIA/elements/commit/287e6c3))
* feat(core): add media i18n values ([371692a](https://github.com/NVIDIA/elements/commit/371692a))
* fix(forms): remove stale html custom data contribution ([c64f40d](https://github.com/NVIDIA/elements/commit/c64f40d))
* fix(markdown): export html custom data ([090c9c3](https://github.com/NVIDIA/elements/commit/090c9c3))
* fix(media): remove stale html custom data contribution ([baedd39](https://github.com/NVIDIA/elements/commit/baedd39))

## <small>2.1.6 (2026-07-22)</small>

* fix(core): clipping descenders on toolbar typography ([7965c3c](https://github.com/NVIDIA/elements/commit/7965c3c))
* fix(lint): update no-missing-gap-space rule to allow gap-optional values ([df74628](https://github.com/NVIDIA/elements/commit/df74628))
* chore(ci): disable no-missing-gap-space rule for specific test files ([47ae4ff](https://github.com/NVIDIA/elements/commit/47ae4ff))

## <small>2.1.5 (2026-07-21)</small>

* fix(core): generate valid standalone framework declarations ([1544477](https://github.com/NVIDIA/elements/commit/1544477))
* chore(release): @nvidia-elements/cli-v2.1.6 [skip ci] ([d6e9957](https://github.com/NVIDIA/elements/commit/d6e9957))
* chore(release): @nvidia-elements/lint-v2.1.2 [skip ci] ([3b700cd](https://github.com/NVIDIA/elements/commit/3b700cd))

## <small>2.1.4 (2026-07-21)</small>

* chore(ci): update lighthouse ([b5b71ca](https://github.com/NVIDIA/elements/commit/b5b71ca))
* chore(release): @nvidia-elements/forms-v2.0.4 [skip ci] ([65b4f9e](https://github.com/NVIDIA/elements/commit/65b4f9e))
* chore(release): @nvidia-elements/lint-v2.1.1 [skip ci] ([efb7a71](https://github.com/NVIDIA/elements/commit/efb7a71))
* fix(cli): improve api metadata ([b2c13ab](https://github.com/NVIDIA/elements/commit/b2c13ab))
* fix(core): collapsed tab group ([b7be2d9](https://github.com/NVIDIA/elements/commit/b7be2d9))
* fix(core): ensure proper property and attribute reflection for button types ([af780c6](https://github.com/NVIDIA/elements/commit/af780c6))
* fix(forms): proper property and attribute reflection for button mixin ([e6093dd](https://github.com/NVIDIA/elements/commit/e6093dd))
* fix(lint): enhance data binding checks and update test cases for popover triggers ([56e4701](https://github.com/NVIDIA/elements/commit/56e4701))
* fix(lint): support framework event bindings ([4a1e72d](https://github.com/NVIDIA/elements/commit/4a1e72d))

## <small>2.1.3 (2026-07-20)</small>

* fix(core): align root tree nodes ([6008461](https://github.com/NVIDIA/elements/commit/6008461))
* chore(release): @nvidia-elements/cli-v2.1.5 [skip ci] ([7e217b8](https://github.com/NVIDIA/elements/commit/7e217b8))
* chore(release): @nvidia-elements/lint-v2.1.0 [skip ci] ([e668854](https://github.com/NVIDIA/elements/commit/e668854))

## <small>2.1.2 (2026-07-20)</small>

* chore(ci): indexnow doc updates ([669552f](https://github.com/NVIDIA/elements/commit/669552f))
* chore(ci): update metrics ([96ebb4b](https://github.com/NVIDIA/elements/commit/96ebb4b))
* chore(release): @nvidia-elements/code-v2.0.2 [skip ci] ([f69e036](https://github.com/NVIDIA/elements/commit/f69e036))
* chore(release): @nvidia-elements/markdown-v2.0.2 [skip ci] ([953ef48](https://github.com/NVIDIA/elements/commit/953ef48))
* chore(release): @nvidia-elements/monaco-v2.0.2 [skip ci] ([12820b1](https://github.com/NVIDIA/elements/commit/12820b1))
* fix(cli): mute interactions on non tty sessions ([ba3230a](https://github.com/NVIDIA/elements/commit/ba3230a))
* fix(core): api documentation ([a02b9e2](https://github.com/NVIDIA/elements/commit/a02b9e2))
* fix(core): page header text wrap issue ([03c481f](https://github.com/NVIDIA/elements/commit/03c481f))
* feat(lint): add prefer-aria-label-in-compact-containers rule ([130279f](https://github.com/NVIDIA/elements/commit/130279f))

## <small>2.1.1 (2026-07-20)</small>

* chore(docs): add custom data reference tests ([af48603](https://github.com/NVIDIA/elements/commit/af48603))
* chore(internals): generate custom data references ([3f2bd36](https://github.com/NVIDIA/elements/commit/3f2bd36))
* fix(code): include custom data documentation references ([f4efebb](https://github.com/NVIDIA/elements/commit/f4efebb))
* fix(core): include custom data documentation references ([bf9168c](https://github.com/NVIDIA/elements/commit/bf9168c))
* fix(markdown): include custom data documentation references ([b887400](https://github.com/NVIDIA/elements/commit/b887400))
* fix(monaco): include custom data documentation references ([75f42f5](https://github.com/NVIDIA/elements/commit/75f42f5))

## 2.1.0 (2026-07-18)

* chore(ci): improve test coverage ([4ef2eb3](https://github.com/NVIDIA/elements/commit/4ef2eb3))
* chore(ci): update lighthouse ([4bffdb2](https://github.com/NVIDIA/elements/commit/4bffdb2))
* chore(ci): update stylelint to version ([522e1c4](https://github.com/NVIDIA/elements/commit/522e1c4))
* chore(ci): upgrade built to ts7 rc ([77117a1](https://github.com/NVIDIA/elements/commit/77117a1))
* chore(release): @nvidia-elements/forms-v2.0.3 [skip ci] ([5285c80](https://github.com/NVIDIA/elements/commit/5285c80))
* chore(release): @nvidia-elements/styles-v2.1.0 [skip ci] ([25eb987](https://github.com/NVIDIA/elements/commit/25eb987))
* feat(core): gauge ([70e115d](https://github.com/NVIDIA/elements/commit/70e115d))
* feat(styles): add grow option for nve-text ([0b895ff](https://github.com/NVIDIA/elements/commit/0b895ff))
* fix(docs): enhance decorator transpilation ([a08584b](https://github.com/NVIDIA/elements/commit/a08584b))
* fix(forms): export controller ([1808462](https://github.com/NVIDIA/elements/commit/1808462))

## <small>2.0.4 (2026-07-08)</small>

* chore(release): @nvidia-elements/forms-v2.0.2 [skip ci] ([35e1073](https://github.com/NVIDIA/elements/commit/35e1073))
* fix(core): coordinate interest and popover interactions ([6f40256](https://github.com/NVIDIA/elements/commit/6f40256))
* fix(forms): coordinate interest and popover interactions ([168f218](https://github.com/NVIDIA/elements/commit/168f218))

## <small>2.0.3 (2026-07-08)</small>

* fix(cli): correct case sensitive identifiers ([6c8cd2b](https://github.com/NVIDIA/elements/commit/6c8cd2b))
* fix(cli): correct metadata description length limit ([1682f8d](https://github.com/NVIDIA/elements/commit/1682f8d))
* fix(cli): improve skills validation ([fe42614](https://github.com/NVIDIA/elements/commit/fe42614))
* fix(cli): version and updater checks ([e6979e0](https://github.com/NVIDIA/elements/commit/e6979e0))
* fix(core): restore preferences input label capitalization ([45f9dd1](https://github.com/NVIDIA/elements/commit/45f9dd1))
* fix(docs): iframe example paths ([eddbd96](https://github.com/NVIDIA/elements/commit/eddbd96))
* fix(internals): add url length validation for url generation ([1bc197e](https://github.com/NVIDIA/elements/commit/1bc197e))
* chore(ci): add slack release hook ([4a8fd85](https://github.com/NVIDIA/elements/commit/4a8fd85))
* chore(ci): update installations via mise ([054992e](https://github.com/NVIDIA/elements/commit/054992e))
* chore(docs): add adoption metrics generation and service ([29e3795](https://github.com/NVIDIA/elements/commit/29e3795))
* chore(docs): fix base url paths ([f97acb6](https://github.com/NVIDIA/elements/commit/f97acb6))
* chore(docs): fix url asset paths ([1cda122](https://github.com/NVIDIA/elements/commit/1cda122))
* chore(docs): improved site metadata and tests ([c58c856](https://github.com/NVIDIA/elements/commit/c58c856))
* chore(docs): update minification config ([0ff44a6](https://github.com/NVIDIA/elements/commit/0ff44a6))
* chore(docs): update notice file ([21da17a](https://github.com/NVIDIA/elements/commit/21da17a))
* chore(release): @nvidia-elements/cli-v2.1.1 [skip ci] ([4a0c00c](https://github.com/NVIDIA/elements/commit/4a0c00c))
* chore(release): @nvidia-elements/cli-v2.1.2 [skip ci] ([089acec](https://github.com/NVIDIA/elements/commit/089acec))
* chore(release): @nvidia-elements/cli-v2.1.3 [skip ci] ([a9a0571](https://github.com/NVIDIA/elements/commit/a9a0571))
* chore(release): @nvidia-elements/cli-v2.1.4 [skip ci] ([5433ff2](https://github.com/NVIDIA/elements/commit/5433ff2))
* chore(starters): cleanup starter readme and templates ([e2e225c](https://github.com/NVIDIA/elements/commit/e2e225c))
* feat(starters): add htmx+go and fix go starter ([d2ecd86](https://github.com/NVIDIA/elements/commit/d2ecd86))

## <small>2.0.2 (2026-06-23)</small>

* fix(core): memory leaks from connected callback states ([f49c0bd](https://github.com/NVIDIA/elements/commit/f49c0bd))
* fix(forms): improve aria attribute management ([daab45f](https://github.com/NVIDIA/elements/commit/daab45f))
* fix(styles): use logical direction styles ([2edd48c](https://github.com/NVIDIA/elements/commit/2edd48c))
* chore(core): remove unused controllers ([59d8349](https://github.com/NVIDIA/elements/commit/59d8349))
* chore(deps): bump vite from 8.0.14 to 8.0.16 ([dfdea58](https://github.com/NVIDIA/elements/commit/dfdea58))
* chore(deps): update ([cc12511](https://github.com/NVIDIA/elements/commit/cc12511))
* chore(docs): cleanup readme ([7f92252](https://github.com/NVIDIA/elements/commit/7f92252))
* chore(release): @nvidia-elements/cli-v2.0.1 [skip ci] ([b3f6d3b](https://github.com/NVIDIA/elements/commit/b3f6d3b))
* chore(release): @nvidia-elements/cli-v2.1.0 [skip ci] ([f51dbc3](https://github.com/NVIDIA/elements/commit/f51dbc3))
* chore(release): @nvidia-elements/code-v2.0.1 [skip ci] ([005d158](https://github.com/NVIDIA/elements/commit/005d158))
* chore(release): @nvidia-elements/forms-v2.0.1 [skip ci] ([adb732e](https://github.com/NVIDIA/elements/commit/adb732e))
* chore(release): @nvidia-elements/lint-v2.0.1 [skip ci] ([fcf4355](https://github.com/NVIDIA/elements/commit/fcf4355))
* chore(release): @nvidia-elements/markdown-v2.0.1 [skip ci] ([931f033](https://github.com/NVIDIA/elements/commit/931f033))
* chore(release): @nvidia-elements/monaco-v2.0.1 [skip ci] ([fb21243](https://github.com/NVIDIA/elements/commit/fb21243))
* chore(release): @nvidia-elements/styles-v2.0.1 [skip ci] ([d04d043](https://github.com/NVIDIA/elements/commit/d04d043))
* chore(release): @nvidia-elements/styles-v2.0.2 [skip ci] ([98a4325](https://github.com/NVIDIA/elements/commit/98a4325))
* chore(themes): add additional tests for css variable completions ([cbf14f8](https://github.com/NVIDIA/elements/commit/cbf14f8))
* feat(cli): improve installer script ([0379d0e](https://github.com/NVIDIA/elements/commit/0379d0e))

## <small>2.0.1 (2026-06-10)</small>

* chore(media): update peer dependency version ([082a5f2](https://github.com/NVIDIA/elements/commit/082a5f2))
* chore(release): @nvidia-elements/cli-v2.0.0 [skip ci] ([7b84169](https://github.com/NVIDIA/elements/commit/7b84169))
* chore(release): @nvidia-elements/code-v2.0.0 [skip ci] ([beb620d](https://github.com/NVIDIA/elements/commit/beb620d))
* chore(release): @nvidia-elements/lint-v2.0.0 [skip ci] ([fc17e13](https://github.com/NVIDIA/elements/commit/fc17e13))
* chore(release): @nvidia-elements/markdown-v2.0.0 [skip ci] ([686ff96](https://github.com/NVIDIA/elements/commit/686ff96))
* chore(release): @nvidia-elements/monaco-v2.0.0 [skip ci] ([50df8a0](https://github.com/NVIDIA/elements/commit/50df8a0))
* fix(cli): handle pnpm build approvals ([ef8dc26](https://github.com/NVIDIA/elements/commit/ef8dc26))
* fix(code): update peer dependency version ([67fa50a](https://github.com/NVIDIA/elements/commit/67fa50a))
* fix(core): select multiple pointer event ([8412f62](https://github.com/NVIDIA/elements/commit/8412f62))
* fix(core): update peer dependency version ([93ca66e](https://github.com/NVIDIA/elements/commit/93ca66e))
* fix(lint): update peer dependency version ([582d326](https://github.com/NVIDIA/elements/commit/582d326))
* fix(markdown): update peer dependency version ([fe76f18](https://github.com/NVIDIA/elements/commit/fe76f18))
* fix(monaco): update peer dependency version ([bc41db8](https://github.com/NVIDIA/elements/commit/bc41db8))
* fix(styles): update peer dependency version ([44ef1da](https://github.com/NVIDIA/elements/commit/44ef1da))

## 2.0.0 (2026-06-08)

* chore(ci): release scope fix ([102f9a3](https://github.com/NVIDIA/elements/commit/102f9a3))
* chore(release): @nvidia-elements/forms-v2.0.0 [skip ci] ([59f3a66](https://github.com/NVIDIA/elements/commit/59f3a66))
* chore(release): @nvidia-elements/styles-v2.0.0 [skip ci] ([f44d145](https://github.com/NVIDIA/elements/commit/f44d145))
* chore(release): @nvidia-elements/themes-v2.0.0 [skip ci] ([9ffdbd2](https://github.com/NVIDIA/elements/commit/9ffdbd2))
* feat(cli)!: promote to stable public release ([ab93fca](https://github.com/NVIDIA/elements/commit/ab93fca))
* feat(code)!: promote to stable public release ([eb00327](https://github.com/NVIDIA/elements/commit/eb00327))
* feat(core)!: promote to stable public release ([cb2859d](https://github.com/NVIDIA/elements/commit/cb2859d))
* feat(forms)!: promote to stable public release ([dc67f62](https://github.com/NVIDIA/elements/commit/dc67f62))
* feat(lint)!: promote to stable public release ([583e44f](https://github.com/NVIDIA/elements/commit/583e44f))
* feat(markdown)!: promote to stable public release ([aa807eb](https://github.com/NVIDIA/elements/commit/aa807eb))
* feat(monaco)!: promote to stable public release ([78c8007](https://github.com/NVIDIA/elements/commit/78c8007))
* feat(styles)!: promote to stable public release ([f07f114](https://github.com/NVIDIA/elements/commit/f07f114))
* feat(themes)!: promote to stable public release ([9c7352f](https://github.com/NVIDIA/elements/commit/9c7352f))

### BREAKING CHANGE

* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>
* Promotes to the stable public 2.0 release line.

Signed-off-by: Cory Rylan <crylan@nvidia.com>

## <small>0.2.4 (2026-06-06)</small>

* chore(ci): update dependencies ([02fa6b5](https://github.com/NVIDIA/elements/commit/02fa6b5))
* chore(docs): cleanup starter links ([0195089](https://github.com/NVIDIA/elements/commit/0195089))
* chore(docs): update deprecations ([1e49a3b](https://github.com/NVIDIA/elements/commit/1e49a3b))
* chore(release): @nvidia-elements/cli-v0.3.0 [skip ci] ([94a0a99](https://github.com/NVIDIA/elements/commit/94a0a99))
* chore(release): @nvidia-elements/cli-v0.3.1 [skip ci] ([a867d59](https://github.com/NVIDIA/elements/commit/a867d59))
* chore(release): @nvidia-elements/monaco-v0.0.12 [skip ci] ([e72e4f9](https://github.com/NVIDIA/elements/commit/e72e4f9))
* chore(release): @nvidia-elements/styles-v0.0.10 [skip ci] ([39a66fc](https://github.com/NVIDIA/elements/commit/39a66fc))
* chore(starters): enable lit library starter ([06d0f39](https://github.com/NVIDIA/elements/commit/06d0f39))
* fix(cli): build approval for mcp-app ([ae62914](https://github.com/NVIDIA/elements/commit/ae62914))
* fix(core): remove deprecations ([50b89f8](https://github.com/NVIDIA/elements/commit/50b89f8))
* fix(styles): deprecation removals ([98f2c2c](https://github.com/NVIDIA/elements/commit/98f2c2c))
* feat(cli): enable lit-library starter support ([9333b0a](https://github.com/NVIDIA/elements/commit/9333b0a))
* feat(lint): deprecation rules ([8cf8337](https://github.com/NVIDIA/elements/commit/8cf8337))
* feat(starters): mcp-app support ([3548972](https://github.com/NVIDIA/elements/commit/3548972))

## <small>0.2.3 (2026-06-03)</small>

* chore(ci): update lighthouse ([f1fb184](https://github.com/NVIDIA/elements/commit/f1fb184))
* chore(docs): update agent documentation and component creation guidelines ([69e3ed5](https://github.com/NVIDIA/elements/commit/69e3ed5))
* chore(release): @nvidia-elements/forms-v0.1.0 [skip ci] ([37b0575](https://github.com/NVIDIA/elements/commit/37b0575))
* fix(core): refactor to use form control mixins ([5e1721d](https://github.com/NVIDIA/elements/commit/5e1721d))
* fix(monaco): refactor to use form control mixin entrypoint ([05c73b9](https://github.com/NVIDIA/elements/commit/05c73b9))
* feat(forms): add form control mixins ([fc88b3a](https://github.com/NVIDIA/elements/commit/fc88b3a))

## <small>0.2.2 (2026-06-03)</small>

* fix(core): chrome scoped registry and popover behavior ([e8bb66c](https://github.com/NVIDIA/elements/commit/e8bb66c))

## <small>0.2.1 (2026-05-29)</small>

* chore(ci): improve workflow default permissions ([878bafb](https://github.com/NVIDIA/elements/commit/878bafb))
* chore(core): test coverage ([f2da970](https://github.com/NVIDIA/elements/commit/f2da970))
* chore(docs): improve docs metadata ([00da961](https://github.com/NVIDIA/elements/commit/00da961))
* fix(core): cleanup timeout on popover close ([a3c1448](https://github.com/NVIDIA/elements/commit/a3c1448))

## 0.2.0 (2026-05-28)

* chore(lint): add combobox api check ([71a34ef](https://github.com/NVIDIA/elements/commit/71a34ef))
* chore(release): @nvidia-elements/cli-v0.2.2 [skip ci] ([c037db6](https://github.com/NVIDIA/elements/commit/c037db6))
* chore(release): @nvidia-elements/cli-v0.2.3 [skip ci] ([0c1812f](https://github.com/NVIDIA/elements/commit/0c1812f))
* feat(core): introduce tag layout options and patterns ([c961584](https://github.com/NVIDIA/elements/commit/c961584))
* fix(ci): ensure node is available in agent sandbox ([27f7bd1](https://github.com/NVIDIA/elements/commit/27f7bd1))
* fix(cli): broken default binary path ([368e6fe](https://github.com/NVIDIA/elements/commit/368e6fe))
* fix(docs): add missing mcp apps and custom elements manifest docs ([56d8415](https://github.com/NVIDIA/elements/commit/56d8415))

## <small>0.1.4 (2026-05-21)</small>

* fix(cli): binary version support ([39106f1](https://github.com/NVIDIA/elements/commit/39106f1))
* fix(cli): handle command args ([0f526e0](https://github.com/NVIDIA/elements/commit/0f526e0))
* fix(core): remove postinstall ([4818481](https://github.com/NVIDIA/elements/commit/4818481))
* chore(ci): add labeler and stale workflows ([31730e8](https://github.com/NVIDIA/elements/commit/31730e8))
* chore(ci): cleanup unused references and improve ci logging ([9280f22](https://github.com/NVIDIA/elements/commit/9280f22))
* chore(docs): add agent tooling guidelines ([5eb909d](https://github.com/NVIDIA/elements/commit/5eb909d))
* chore(docs): metadata structure fixes ([efb89f7](https://github.com/NVIDIA/elements/commit/efb89f7))
* chore(release): @nvidia-elements/cli-v0.2.1 [skip ci] ([a4e3dad](https://github.com/NVIDIA/elements/commit/a4e3dad))
* chore(starters): add agents files ([64eac99](https://github.com/NVIDIA/elements/commit/64eac99))

## <small>0.1.3 (2026-05-19)</small>

* fix(core): correct read only property ([b9e7588](https://github.com/NVIDIA/elements/commit/b9e7588))
* chore(release): @nvidia-elements/cli-v0.2.0 [skip ci] ([3c83f7d](https://github.com/NVIDIA/elements/commit/3c83f7d))

## <small>0.1.2 (2026-05-18)</small>

* feat(cli): add multiple version detection ([c98786a](https://github.com/NVIDIA/elements/commit/c98786a))
* feat(cli): support cli skills ([41eb7c9](https://github.com/NVIDIA/elements/commit/41eb7c9))
* feat(cli): support mcp apps and improved error handling ([17c3141](https://github.com/NVIDIA/elements/commit/17c3141))
* fix(core): button contrast state ([4bafa47](https://github.com/NVIDIA/elements/commit/4bafa47))
* fix(themes): refactor conversions and fix out of bound colors ([4e98a7a](https://github.com/NVIDIA/elements/commit/4e98a7a))
* chore(ci): lighthouse ([beee0dd](https://github.com/NVIDIA/elements/commit/beee0dd))
* chore(ci): update agent configurations ([cbd664c](https://github.com/NVIDIA/elements/commit/cbd664c))
* chore(ci): upgrade to typescript 7 ([d9c9705](https://github.com/NVIDIA/elements/commit/d9c9705))
* chore(core): update snapshots ([5c9bd5f](https://github.com/NVIDIA/elements/commit/5c9bd5f))
* chore(docs): add media docs support ([f3906cb](https://github.com/NVIDIA/elements/commit/f3906cb))
* chore(docs): add test command and configuration for vitest ([1e56150](https://github.com/NVIDIA/elements/commit/1e56150))
* chore(docs): fixup metadata issues ([b931ff5](https://github.com/NVIDIA/elements/commit/b931ff5))
* chore(docs): remove runtime comments ([6fa19e5](https://github.com/NVIDIA/elements/commit/6fa19e5))
* chore(internals): add new rules for class inheritance and aria attribute management ([c25838a](https://github.com/NVIDIA/elements/commit/c25838a))
* chore(release): @nvidia-elements/cli-v0.0.12 [skip ci] ([ce02646](https://github.com/NVIDIA/elements/commit/ce02646))
* chore(release): @nvidia-elements/cli-v0.1.0 [skip ci] ([e8e3187](https://github.com/NVIDIA/elements/commit/e8e3187))
* chore(release): @nvidia-elements/code-v0.0.9 [skip ci] ([098029d](https://github.com/NVIDIA/elements/commit/098029d))
* chore(release): @nvidia-elements/create-v0.0.8 [skip ci] ([bfcb1fc](https://github.com/NVIDIA/elements/commit/bfcb1fc))
* chore(release): @nvidia-elements/lint-v0.3.1 [skip ci] ([b3c65cc](https://github.com/NVIDIA/elements/commit/b3c65cc))
* chore(release): @nvidia-elements/markdown-v0.0.9 [skip ci] ([a321984](https://github.com/NVIDIA/elements/commit/a321984))
* chore(release): @nvidia-elements/monaco-v0.0.11 [skip ci] ([a076aee](https://github.com/NVIDIA/elements/commit/a076aee))
* chore(release): @nvidia-elements/themes-v0.0.11 [skip ci] ([8618c39](https://github.com/NVIDIA/elements/commit/8618c39))

## <small>0.1.1 (2026-05-13)</small>

* chore(ci): add knip configuration for unused dep linting ([1d039cd](https://github.com/NVIDIA/elements/commit/1d039cd))
* chore(ci): improve codex support ([38c429f](https://github.com/NVIDIA/elements/commit/38c429f))
* chore(ci): update pnpm and node ([26aba55](https://github.com/NVIDIA/elements/commit/26aba55))
* chore(media): package metadata ([a7b3b7a](https://github.com/NVIDIA/elements/commit/a7b3b7a))
* chore(release): @nvidia-elements/cli-v0.0.11 [skip ci] ([1e61870](https://github.com/NVIDIA/elements/commit/1e61870))
* chore(release): @nvidia-elements/forms-v0.0.8 [skip ci] ([2d04bfd](https://github.com/NVIDIA/elements/commit/2d04bfd))
* chore(release): @nvidia-elements/styles-v0.0.9 [skip ci] ([bd4ec9f](https://github.com/NVIDIA/elements/commit/bd4ec9f))
* chore(release): @nvidia-elements/themes-v0.0.10 [skip ci] ([3a402bc](https://github.com/NVIDIA/elements/commit/3a402bc))
* chore(starters): package metadata ([7dff9c9](https://github.com/NVIDIA/elements/commit/7dff9c9))
* fix(cli): improve context ([7ca3fa6](https://github.com/NVIDIA/elements/commit/7ca3fa6))
* fix(cli): package metadata ([2ebfca5](https://github.com/NVIDIA/elements/commit/2ebfca5))
* fix(code): package metadata ([ffb19c5](https://github.com/NVIDIA/elements/commit/ffb19c5))
* fix(core): package metadata ([bbd8b8c](https://github.com/NVIDIA/elements/commit/bbd8b8c))
* fix(create): package metadata ([0cbaadc](https://github.com/NVIDIA/elements/commit/0cbaadc))
* fix(forms): package metadata ([1182721](https://github.com/NVIDIA/elements/commit/1182721))
* fix(lint): package metadata ([b5785fb](https://github.com/NVIDIA/elements/commit/b5785fb))
* fix(markdown): package metadata ([c322cd5](https://github.com/NVIDIA/elements/commit/c322cd5))
* fix(monaco): package metadata ([ebe24ce](https://github.com/NVIDIA/elements/commit/ebe24ce))
* fix(styles): package metadata ([16675f2](https://github.com/NVIDIA/elements/commit/16675f2))
* fix(themes): package metadata ([83b2273](https://github.com/NVIDIA/elements/commit/83b2273))

## 0.1.0 (2026-05-05)

* feat(core): add nve-format-number component ([d49ec24](https://github.com/NVIDIA/elements/commit/d49ec24))
* feat(lint): improve deprecated api migration rules ([d61ec17](https://github.com/NVIDIA/elements/commit/d61ec17))
* chore(ci): lint corrections for missing nve-logo content ([6fc306f](https://github.com/NVIDIA/elements/commit/6fc306f))
* chore(docs): add codex link ([36473c1](https://github.com/NVIDIA/elements/commit/36473c1))
* chore(docs): improve migration docs and layouts ([d905928](https://github.com/NVIDIA/elements/commit/d905928))
* chore(release): @nvidia-elements/cli-v0.0.10 [skip ci] ([72fe1ff](https://github.com/NVIDIA/elements/commit/72fe1ff))
* chore(release): @nvidia-elements/code-v0.0.8 [skip ci] ([1f779f9](https://github.com/NVIDIA/elements/commit/1f779f9))
* chore(release): @nvidia-elements/lint-v0.2.1 [skip ci] ([4a47a83](https://github.com/NVIDIA/elements/commit/4a47a83))
* chore(release): @nvidia-elements/lint-v0.3.0 [skip ci] ([05610ae](https://github.com/NVIDIA/elements/commit/05610ae))
* chore(release): @nvidia-elements/markdown-v0.0.8 [skip ci] ([8f687c7](https://github.com/NVIDIA/elements/commit/8f687c7))
* chore(release): @nvidia-elements/monaco-v0.0.10 [skip ci] ([60ec7eb](https://github.com/NVIDIA/elements/commit/60ec7eb))
* chore(release): @nvidia-elements/monaco-v0.0.8 [skip ci] ([76e5b06](https://github.com/NVIDIA/elements/commit/76e5b06))
* chore(release): @nvidia-elements/monaco-v0.0.9 [skip ci] ([4a07ec6](https://github.com/NVIDIA/elements/commit/4a07ec6))
* fix(cli): improved migration context ([771e194](https://github.com/NVIDIA/elements/commit/771e194))
* fix(monaco): address timing issue in validation patch ([1ac01cb](https://github.com/NVIDIA/elements/commit/1ac01cb))
* fix(monaco): patch monaco-editor broken paste action ([35f27ce](https://github.com/NVIDIA/elements/commit/35f27ce))

## <small>0.0.12 (2026-05-01)</small>

* chore(ci): coder rabbit and sitemap verification ([97f3aca](https://github.com/NVIDIA/elements/commit/97f3aca))
* chore(ci): lint cleanup ([9b5509f](https://github.com/NVIDIA/elements/commit/9b5509f))
* chore(ci): update lock ([0db8ccf](https://github.com/NVIDIA/elements/commit/0db8ccf))
* chore(deps): update dependabot configuration ([c16abb8](https://github.com/NVIDIA/elements/commit/c16abb8))
* chore(docs): accept data grid vocabulary terms ([3de7ab9](https://github.com/NVIDIA/elements/commit/3de7ab9))
* chore(docs): page content description metadata ([db85e92](https://github.com/NVIDIA/elements/commit/db85e92))
* chore(media): dependency declaration ([ca01a81](https://github.com/NVIDIA/elements/commit/ca01a81))
* chore(release): @nvidia-elements/lint-v0.1.2 [skip ci] ([e41977d](https://github.com/NVIDIA/elements/commit/e41977d))
* chore(release): @nvidia-elements/lint-v0.2.0 [skip ci] ([87dd69e](https://github.com/NVIDIA/elements/commit/87dd69e))
* chore(release): @nvidia-elements/styles-v0.0.8 [skip ci] ([4b7e50f](https://github.com/NVIDIA/elements/commit/4b7e50f))
* fix(code): dependency declaration ([9840b7e](https://github.com/NVIDIA/elements/commit/9840b7e))
* fix(core): dependency declaration ([db76b90](https://github.com/NVIDIA/elements/commit/db76b90))
* fix(lint): dependency declaration ([8fb986e](https://github.com/NVIDIA/elements/commit/8fb986e))
* fix(lint): unpinned and missing dependencies ([80616e7](https://github.com/NVIDIA/elements/commit/80616e7))
* fix(markdown): dependency declaration ([4ef9807](https://github.com/NVIDIA/elements/commit/4ef9807))
* fix(monaco): dependency declaration ([c0fa0ac](https://github.com/NVIDIA/elements/commit/c0fa0ac))
* fix(styles): dependency declaration ([bdea9a8](https://github.com/NVIDIA/elements/commit/bdea9a8))
* feat(lint): add rules to disallow slotted popovers and tailwind classes ([ad101dd](https://github.com/NVIDIA/elements/commit/ad101dd))

## <small>0.0.11 (2026-04-29)</small>

* fix(cli): reduce context memory usage ([85e1ba3](https://github.com/NVIDIA/elements/commit/85e1ba3))
* fix(core): improve grid dynamic column re-render ([f81d846](https://github.com/NVIDIA/elements/commit/f81d846))
* fix(lint): recognize lit boolean binding on popover hidden attribute ([38281fb](https://github.com/NVIDIA/elements/commit/38281fb))
* chore(ci): enable max params lint rule ([453b378](https://github.com/NVIDIA/elements/commit/453b378))
* chore(docs): sitemap ([c43ad8f](https://github.com/NVIDIA/elements/commit/c43ad8f))
* chore(release): @nvidia-elements/cli-v0.0.8 [skip ci] ([70f2287](https://github.com/NVIDIA/elements/commit/70f2287))
* chore(release): @nvidia-elements/cli-v0.0.9 [skip ci] ([99737bf](https://github.com/NVIDIA/elements/commit/99737bf))
* chore(release): @nvidia-elements/lint-v0.1.0 [skip ci] ([1df4634](https://github.com/NVIDIA/elements/commit/1df4634))
* chore(release): @nvidia-elements/lint-v0.1.1 [skip ci] ([f62bb11](https://github.com/NVIDIA/elements/commit/f62bb11))

## <small>0.0.10 (2026-04-28)</small>

* fix(cli): migration url paths ([823c8c4](https://github.com/NVIDIA/elements/commit/823c8c4))
* fix(core): missing stop icon svg ([40f6eaa](https://github.com/NVIDIA/elements/commit/40f6eaa))
* fix(lint): interestfor support on popover triggers ([73e2000](https://github.com/NVIDIA/elements/commit/73e2000))
* chore(docs): lint and migration cleanup ([0b24b79](https://github.com/NVIDIA/elements/commit/0b24b79))
* feat(lint): no deprecated global attribute value ([644d32b](https://github.com/NVIDIA/elements/commit/644d32b))

## <small>0.0.9 (2026-04-28)</small>

* chore(ci): update eslint ([1c1e64f](https://github.com/NVIDIA/elements/commit/1c1e64f))
* chore(docs): fix broken nav link ([a7f0123](https://github.com/NVIDIA/elements/commit/a7f0123))
* chore(internals): add spdx eslint rule ([2276640](https://github.com/NVIDIA/elements/commit/2276640))
* fix(core): line height and wrap fix ([afdcb21](https://github.com/NVIDIA/elements/commit/afdcb21))

## <small>0.0.8 (2026-04-24)</small>

* chore(ci): add code rabbit config ([cf98be6](https://github.com/NVIDIA/elements/commit/cf98be6))
* chore(ci): add spdx license headers ([58fddc0](https://github.com/NVIDIA/elements/commit/58fddc0))
* chore(ci): correct formatting post migration ([027beb7](https://github.com/NVIDIA/elements/commit/027beb7))
* chore(ci): regenerate lockfile after migration ([b574863](https://github.com/NVIDIA/elements/commit/b574863))
* chore(cli): reset versions ([0857cd8](https://github.com/NVIDIA/elements/commit/0857cd8))
* chore(code): reset versions ([70ad3e3](https://github.com/NVIDIA/elements/commit/70ad3e3))
* chore(core): reset versions ([d68ad03](https://github.com/NVIDIA/elements/commit/d68ad03))
* chore(create): reset versions ([7f6677a](https://github.com/NVIDIA/elements/commit/7f6677a))
* chore(forms): reset versions ([b09ac77](https://github.com/NVIDIA/elements/commit/b09ac77))
* chore(lint): reset versions ([06ada18](https://github.com/NVIDIA/elements/commit/06ada18))
* chore(markdown): reset versions ([536b760](https://github.com/NVIDIA/elements/commit/536b760))
* chore(monaco): reset versions ([f2ec095](https://github.com/NVIDIA/elements/commit/f2ec095))
* chore(release): @nvidia-elements/themes-v0.0.9 [skip ci] ([535727f](https://github.com/NVIDIA/elements/commit/535727f))
* chore(styles): reset versions ([37a6158](https://github.com/NVIDIA/elements/commit/37a6158))
* chore(themes): reset versions ([e5e4363](https://github.com/NVIDIA/elements/commit/e5e4363))
* fix(core): remove legacy mlv prefixing ([755902b](https://github.com/NVIDIA/elements/commit/755902b))
* fix(themes): remove legacy mlv prefixing ([ac337d1](https://github.com/NVIDIA/elements/commit/ac337d1))

## 0.0.0

Initial pre-release.
