const { run } = require("hardhat");
const { getDeployedAddress, loadDeployments } = require("../utils/deployments");
const { delay } = require("../utils/helpers");

async function main() {
  console.log("\n🔍 Starting TokenContract Verification...\n");
  
  const network = await ethers.provider.getNetwork();
  
  try {
    // Загружаем информацию о деплое
    const deployments = loadDeployments(network);
    
    if (!deployments.TokenContract) {
      console.log("❌ TokenContract not found in deployments");
      process.exit(1);
    }
    
    const tokenAddress = deployments.TokenContract.address;
    const constructorArgs = deployments.TokenContract.constructorArgs || [];
    
    console.log(`📍 Contract address: ${tokenAddress}`);
    console.log(`📝 Constructor arguments:`, constructorArgs);
    
    // Ждем немного перед верификацией (BscScan может не сразу индексировать)
    console.log("\n⏳ Waiting 30 seconds for BscScan to index the contract...");
    await delay(30000);
    
    // Запускаем верификацию
    console.log("\n🚀 Running verification...");
    
    await run("verify:verify", {
      address: tokenAddress,
      constructorArguments: constructorArgs,
      contract: "contracts/TokenContract.sol:TokenContract"
    });
    
    console.log("\n✅ TokenContract verified successfully!");
    
    const networkName = network.chainId === 56n ? "bscscan.com" : "testnet.bscscan.com";
    console.log(`🔗 View on BscScan: https://${networkName}/address/${tokenAddress}#code`);
    
  } catch (error) {
    if (error.message.includes("Already Verified")) {
      console.log("✅ Contract is already verified!");
    } else {
      console.error("❌ Verification failed:", error);
      process.exit(1);
    }
  }
}

// Запуск скрипта
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });