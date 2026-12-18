# Embedding model weights

This directory holds the ResNet-18 penultimate-layer embedding model used by
the optional server-side embedding-pairing path in `../embeddingModel.js`.

The weights are **not included** in this source snapshot. Their training data
and redistribution terms were unresolved at snapshot time, so publication was
held back. The embedding-pairing path is disabled by default
(`EMBEDDING_PAIRING_ENABLED` in `../aiConfig.js`) and does not load a model
unless that flag is enabled.

To use the path, supply a model whose provenance and license you have verified
and place it here as `resnet18-penultimate.onnx`. Any license grant for the
project code does not cover the weights.
