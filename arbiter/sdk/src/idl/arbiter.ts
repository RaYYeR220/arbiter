/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/arbiter.json`.
 */
export type Arbiter = {
  "address": "5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY",
  "metadata": {
    "name": "arbiter",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "buy",
      "docs": [
        "Buy YES/NO shares from the constant-product AMM."
      ],
      "discriminator": [
        102,
        6,
        61,
        18,
        1,
        218,
        235,
        234
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.market_id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "traderTokenAccount",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "side",
          "type": {
            "defined": {
              "name": "side"
            }
          }
        },
        {
          "name": "amountIn",
          "type": "u64"
        },
        {
          "name": "minSharesOut",
          "type": "u128"
        }
      ]
    },
    {
      "name": "claim",
      "docs": [
        "Redeem winning shares pro-rata from the vault."
      ],
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "claimant",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.market_id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "claimant"
              }
            ]
          }
        },
        {
          "name": "claimantTokenAccount",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "createMarket",
      "docs": [
        "Permissionlessly create a binary over/under market on a World Cup stat."
      ],
      "discriminator": [
        103,
        226,
        97,
        235,
        200,
        188,
        251,
        254
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "creator"
              },
              {
                "kind": "arg",
                "path": "args.market_id"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "creatorTokenAccount",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "args",
          "type": {
            "defined": {
              "name": "createMarketArgs"
            }
          }
        }
      ]
    },
    {
      "name": "reclaim",
      "docs": [
        "Creator recovers seed liquidity if the winning side has no holders."
      ],
      "discriminator": [
        44,
        177,
        236,
        249,
        145,
        109,
        163,
        186
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.market_id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "creatorTokenAccount",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "sell",
      "docs": [
        "Sell YES/NO shares back to the AMM."
      ],
      "discriminator": [
        51,
        230,
        133,
        164,
        1,
        127,
        131,
        173
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.market_id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "traderTokenAccount",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "side",
          "type": {
            "defined": {
              "name": "side"
            }
          }
        },
        {
          "name": "sharesIn",
          "type": "u128"
        },
        {
          "name": "minAmountOut",
          "type": "u64"
        }
      ]
    },
    {
      "name": "settle",
      "docs": [
        "Trustlessly resolve the market by CPI-verifying a TxLINE Merkle proof."
      ],
      "discriminator": [
        175,
        42,
        185,
        87,
        144,
        131,
        102,
        212
      ],
      "accounts": [
        {
          "name": "settler",
          "docs": [
            "Permissionless — anyone (e.g. a keeper) may submit the resolving proof."
          ],
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.market_id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "dailyScoresMerkleRoots",
          "docs": [
            "Merkle root within are validated inside `validate_stat` via CPI."
          ]
        },
        {
          "name": "oracleProgram",
          "docs": [
            "CPI target. Pinned at market creation to a known TxLINE deployment."
          ]
        }
      ],
      "args": [
        {
          "name": "claimedOutcome",
          "type": {
            "defined": {
              "name": "side"
            }
          }
        },
        {
          "name": "ts",
          "type": "i64"
        },
        {
          "name": "fixtureSummary",
          "type": {
            "defined": {
              "name": "scoresBatchSummary"
            }
          }
        },
        {
          "name": "fixtureProof",
          "type": {
            "vec": {
              "defined": {
                "name": "proofNode"
              }
            }
          }
        },
        {
          "name": "mainTreeProof",
          "type": {
            "vec": {
              "defined": {
                "name": "proofNode"
              }
            }
          }
        },
        {
          "name": "statA",
          "type": {
            "defined": {
              "name": "statTerm"
            }
          }
        },
        {
          "name": "statB",
          "type": {
            "option": {
              "defined": {
                "name": "statTerm"
              }
            }
          }
        },
        {
          "name": "op",
          "type": {
            "option": {
              "defined": {
                "name": "binaryExpression"
              }
            }
          }
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "position",
      "discriminator": [
        170,
        188,
        143,
        228,
        122,
        64,
        247,
        208
      ]
    }
  ],
  "events": [
    {
      "name": "claimed",
      "discriminator": [
        217,
        192,
        123,
        72,
        108,
        150,
        248,
        33
      ]
    },
    {
      "name": "marketCreated",
      "discriminator": [
        88,
        184,
        130,
        231,
        226,
        84,
        6,
        58
      ]
    },
    {
      "name": "marketResolved",
      "discriminator": [
        89,
        67,
        230,
        95,
        143,
        106,
        199,
        202
      ]
    },
    {
      "name": "traded",
      "discriminator": [
        225,
        202,
        73,
        175,
        147,
        43,
        160,
        150
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "resolveTimeInPast",
      "msg": "Resolve time must be in the future"
    },
    {
      "code": 6001,
      "name": "zeroFunding",
      "msg": "Funding amount must be greater than zero"
    },
    {
      "code": 6002,
      "name": "feeTooHigh",
      "msg": "Fee exceeds the maximum allowed"
    },
    {
      "code": 6003,
      "name": "marketNotOpen",
      "msg": "Market is not open for trading"
    },
    {
      "code": 6004,
      "name": "tradingClosed",
      "msg": "Trading window has closed (past resolve time)"
    },
    {
      "code": 6005,
      "name": "notYetResolvable",
      "msg": "Market is not yet resolvable"
    },
    {
      "code": 6006,
      "name": "alreadyResolved",
      "msg": "Market is already resolved"
    },
    {
      "code": 6007,
      "name": "notResolved",
      "msg": "Market is not resolved yet"
    },
    {
      "code": 6008,
      "name": "mathError",
      "msg": "AMM math failed (overflow or invalid state)"
    },
    {
      "code": 6009,
      "name": "slippageExceeded",
      "msg": "Slippage: output below minimum"
    },
    {
      "code": 6010,
      "name": "insufficientShares",
      "msg": "Insufficient shares in position"
    },
    {
      "code": 6011,
      "name": "fixtureMismatch",
      "msg": "Proof fixture does not match the market"
    },
    {
      "code": 6012,
      "name": "statMismatch",
      "msg": "Proof stat key/period does not match the market"
    },
    {
      "code": 6013,
      "name": "proofBeforeResolve",
      "msg": "Proof timestamp precedes the resolve time"
    },
    {
      "code": 6014,
      "name": "nothingToClaim",
      "msg": "Nothing to claim on the winning side"
    },
    {
      "code": 6015,
      "name": "notCreator",
      "msg": "Only the creator may reclaim seed liquidity"
    },
    {
      "code": 6016,
      "name": "hasWinners",
      "msg": "Winning side has holders; reclaim is unavailable"
    },
    {
      "code": 6017,
      "name": "unknownOracle",
      "msg": "Oracle program is not a known TxLINE deployment"
    },
    {
      "code": 6018,
      "name": "oracleMismatch",
      "msg": "Oracle program does not match the market's pinned oracle"
    },
    {
      "code": 6019,
      "name": "badOpeningOdds",
      "msg": "Opening odds out of range or produce a zero reserve"
    },
    {
      "code": 6020,
      "name": "badCombine",
      "msg": "Combined market needs both a second stat and a combine op"
    },
    {
      "code": 6021,
      "name": "predicateFailed",
      "msg": "Oracle did not return TRUE for the claimed outcome's predicate"
    }
  ],
  "types": [
    {
      "name": "binaryExpression",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "add"
          },
          {
            "name": "subtract"
          }
        ]
      }
    },
    {
      "name": "claimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "claimant",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": {
              "defined": {
                "name": "side"
              }
            }
          },
          {
            "name": "shares",
            "type": "u128"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "combineOp",
      "docs": [
        "How a combined (two-stat) market folds its two proven terms before the",
        "comparison/threshold is applied. Mirrors `txoracle::BinaryExpression`."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "add"
          },
          {
            "name": "subtract"
          }
        ]
      }
    },
    {
      "name": "comparison",
      "docs": [
        "Over/under comparison. `EqualTo` is intentionally excluded: a binary market",
        "needs a clean integer complement, which only `>`/`<` provide."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "greaterThan"
          },
          {
            "name": "lessThan"
          }
        ]
      }
    },
    {
      "name": "createMarketArgs",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u64"
          },
          {
            "name": "oracleProgram",
            "type": "pubkey"
          },
          {
            "name": "fixtureId",
            "type": "i64"
          },
          {
            "name": "statKey",
            "type": "u32"
          },
          {
            "name": "statPeriod",
            "type": "i32"
          },
          {
            "name": "statKey2",
            "docs": [
              "Optional second stat for a combined (total) market."
            ],
            "type": {
              "option": "u32"
            }
          },
          {
            "name": "statPeriod2",
            "type": "i32"
          },
          {
            "name": "combine",
            "docs": [
              "`Some` iff `stat_key2` is `Some` — how the two stats are folded."
            ],
            "type": {
              "option": {
                "defined": {
                  "name": "combineOp"
                }
              }
            }
          },
          {
            "name": "comparison",
            "type": {
              "defined": {
                "name": "comparison"
              }
            }
          },
          {
            "name": "threshold",
            "type": "i32"
          },
          {
            "name": "resolveTime",
            "type": "i64"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "funding",
            "type": "u64"
          },
          {
            "name": "openingYesBps",
            "docs": [
              "Opening YES probability in basis points. `0` defaults to 5000 (50/50);",
              "any explicit value must sit in [MIN_OPENING_BPS, MAX_OPENING_BPS]."
            ],
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "market",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u64"
          },
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "oracleProgram",
            "docs": [
              "The txoracle program this market trusts for settlement. Pinned at",
              "creation to a known TxLINE deployment so no one can settle through a",
              "counterfeit verifier."
            ],
            "type": "pubkey"
          },
          {
            "name": "fixtureId",
            "docs": [
              "TxLINE fixture id this market settles against."
            ],
            "type": "i64"
          },
          {
            "name": "statKey",
            "docs": [
              "Encoded TxLINE stat key (e.g. soccer P1 goals at full time)."
            ],
            "type": "u32"
          },
          {
            "name": "statPeriod",
            "docs": [
              "Stat period dimension carried in the proof's ScoreStat."
            ],
            "type": "i32"
          },
          {
            "name": "statKey2",
            "docs": [
              "Optional second TxLINE stat key for a combined (total) market. `Some`",
              "iff `combine` is `Some`."
            ],
            "type": {
              "option": "u32"
            }
          },
          {
            "name": "statPeriod2",
            "docs": [
              "Period for the second stat. Meaningful only when `stat_key2` is `Some`."
            ],
            "type": "i32"
          },
          {
            "name": "combine",
            "docs": [
              "How the two proven stats are folded before comparison. `Some` iff",
              "`stat_key2` is `Some`; `None` for a single-stat market."
            ],
            "type": {
              "option": {
                "defined": {
                  "name": "combineOp"
                }
              }
            }
          },
          {
            "name": "comparison",
            "type": {
              "defined": {
                "name": "comparison"
              }
            }
          },
          {
            "name": "threshold",
            "type": "i32"
          },
          {
            "name": "resolveTime",
            "docs": [
              "Unix seconds; trading closes and settlement opens at this time."
            ],
            "type": "i64"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "reserveYes",
            "type": "u128"
          },
          {
            "name": "reserveNo",
            "type": "u128"
          },
          {
            "name": "supplyYes",
            "type": "u128"
          },
          {
            "name": "supplyNo",
            "type": "u128"
          },
          {
            "name": "collateral",
            "docs": [
              "Collateral (USDC base units) currently held in the vault."
            ],
            "type": "u64"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "marketStatus"
              }
            }
          },
          {
            "name": "outcome",
            "type": {
              "option": {
                "defined": {
                  "name": "side"
                }
              }
            }
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "marketCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "fixtureId",
            "type": "i64"
          },
          {
            "name": "statKey",
            "type": "u32"
          },
          {
            "name": "comparison",
            "type": {
              "defined": {
                "name": "comparison"
              }
            }
          },
          {
            "name": "threshold",
            "type": "i32"
          },
          {
            "name": "resolveTime",
            "type": "i64"
          },
          {
            "name": "funding",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "marketResolved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": {
              "defined": {
                "name": "side"
              }
            }
          },
          {
            "name": "ts",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "open"
          },
          {
            "name": "resolved"
          }
        ]
      }
    },
    {
      "name": "position",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "yesShares",
            "type": "u128"
          },
          {
            "name": "noShares",
            "type": "u128"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "proofNode",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "hash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "isRightSibling",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "scoreStat",
      "docs": [
        "The on-chain representation of a single, provable key-value statistic.",
        "This is the leaf of the inner-most Merkle tree."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "key",
            "type": "u32"
          },
          {
            "name": "value",
            "type": "i32"
          },
          {
            "name": "period",
            "type": "i32"
          }
        ]
      }
    },
    {
      "name": "scoresBatchSummary",
      "docs": [
        "The summary for a single fixture's scores events within a 5-minute batch.",
        "This contains the root of the sub-tree of all events for that fixture."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "fixtureId",
            "type": "i64"
          },
          {
            "name": "updateStats",
            "type": {
              "defined": {
                "name": "scoresUpdateStats"
              }
            }
          },
          {
            "name": "eventsSubTreeRoot",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "scoresUpdateStats",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "updateCount",
            "type": "i32"
          },
          {
            "name": "minTimestamp",
            "type": "i64"
          },
          {
            "name": "maxTimestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "side",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "yes"
          },
          {
            "name": "no"
          }
        ]
      }
    },
    {
      "name": "statTerm",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "statToProve",
            "type": {
              "defined": {
                "name": "scoreStat"
              }
            }
          },
          {
            "name": "eventStatRoot",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "statProof",
            "type": {
              "vec": {
                "defined": {
                  "name": "proofNode"
                }
              }
            }
          }
        ]
      }
    },
    {
      "name": "traded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "side",
            "type": {
              "defined": {
                "name": "side"
              }
            }
          },
          {
            "name": "isBuy",
            "type": "bool"
          },
          {
            "name": "shares",
            "type": "u128"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
