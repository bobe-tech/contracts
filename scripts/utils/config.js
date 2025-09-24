require("dotenv").config();

const config = {
  testnet: {
    network: "bscTestnet",
    chainId: 97,
    rpcUrl: process.env.BSC_TESTNET_RPC_URL,
    
    // Временные адреса для деплоя (потом передадим на Safe)
    adminAddress: process.env.TESTNET_ADMIN_ADDRESS,
    fundingAddress: process.env.TESTNET_FUNDING_ADDRESS,
    announcerAddress: process.env.TESTNET_ANNOUNCER_ADDRESS,
    
    // Safe Multisig адреса
    adminMultisig: process.env.TESTNET_ADMIN_MULTISIG,
    fundingMultisig: process.env.TESTNET_FUNDING_MULTISIG,
    announcerMultisig: process.env.TESTNET_ANNOUNCER_MULTISIG,
    
    // Внешние контракты
    usdtAddress: process.env.TESTNET_USDT_ADDRESS,
    bnbPriceFeed: process.env.TESTNET_BNB_PRICE_FEED,
    pancakeRouter: process.env.TESTNET_PANCAKE_ROUTER,
    
    // Параметры для деплоя
    gasPrice: "10000000000", // 10 gwei
    confirmations: 2
  },
  
  mainnet: {
    network: "bscMainnet",
    chainId: 56,
    rpcUrl: process.env.BSC_MAINNET_RPC_URL,
    
    // Временные адреса для деплоя (потом передадим на Safe)
    adminAddress: process.env.MAINNET_ADMIN_ADDRESS,
    fundingAddress: process.env.MAINNET_FUNDING_ADDRESS,
    announcerAddress: process.env.MAINNET_ANNOUNCER_ADDRESS,
    
    // Safe Multisig адреса
    adminMultisig: process.env.MAINNET_ADMIN_MULTISIG,
    fundingMultisig: process.env.MAINNET_FUNDING_MULTISIG,
    announcerMultisig: process.env.MAINNET_ANNOUNCER_MULTISIG,
    
    // Внешние контракты
    usdtAddress: process.env.MAINNET_USDT_ADDRESS,
    bnbPriceFeed: process.env.MAINNET_BNB_PRICE_FEED,
    pancakeRouter: process.env.MAINNET_PANCAKE_ROUTER,
    
    // Параметры для деплоя
    gasPrice: "3000000000", // 3 gwei
    confirmations: 5
  }
};

function getConfig(network) {
  const networkName = network?.name || network;
  
  if (networkName === "bscTestnet" || networkName === "testnet") {
    return config.testnet;
  } else if (networkName === "bscMainnet" || networkName === "mainnet") {
    return config.mainnet;
  } else {
    throw new Error(`Unknown network: ${networkName}`);
  }
}

module.exports = {
  config,
  getConfig
};