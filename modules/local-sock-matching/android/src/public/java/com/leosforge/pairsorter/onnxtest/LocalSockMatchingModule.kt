package com.leosforge.pairsorter.onnxtest

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LocalSockMatchingModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("PairSorterLocalSockMatching")
        Constants("available" to false)
    }
}
